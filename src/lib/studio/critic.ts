// ReelForge Studio — Visual Critic pipeline.
//
// Scores a generated clip against viral retention heuristics by extracting
// frames at adaptive fps, sending each to the VLM with a structured-output
// prompt, aggregating scores, and persisting a Critique row.
//
// The verdict (pass / retry / fail) can be used by pipeline.ts to auto-gate
// assembly — sub-par clips get routed back for re-generation with the critic's
// feedback appended to the prompt.
//
// Cost guard: caps total VLM calls at maxFrames (default 12). For a 30s clip
// at 2fps that's 60 frames → we sample at ~0.4fps to stay within the cap.
import { execFile } from 'child_process'
import fs from 'fs'
import fsp from 'fs/promises'
import path from 'path'
import os from 'os'
import ZAI from 'z-ai-web-dev-sdk'
import { db } from '@/lib/db'
import { safeJoin } from './storage'
import { probeDuration } from './ffmpeg'

type ZaiClient = Awaited<ReturnType<typeof ZAI.create>>
const globalForZai = globalThis as unknown as { __rfZai: ZaiClient | undefined }
async function getZai(): Promise<ZaiClient> {
  if (!globalForZai.__rfZai) globalForZai.__rfZai = await ZAI.create()
  return globalForZai.__rfZai
}

// ── Types ───────────────────────────────────────────────────────────────────

export interface FrameScores {
  cameraVelocity: number    // 0-10: motion energy vs shot intent
  visualComplexity: number  // 0-10: edge density + color variance
  focalClarity: number      // 0-10: subject in frame + sharp
  hookRetention: number     // 0-10: scroll-stopping power
  temporalCoherence: number // 0-10: matches prior shot's lighting/subject
}

export interface CritiqueResult {
  id: string
  assetId: string
  shotIndex: number
  scores: FrameScores
  overall: number
  feedback: string
  verdict: 'pass' | 'retry' | 'fail'
  framesAnalyzed: number
  createdAt: string
}

interface CritiqueDTO {
  id: string
  assetId: string
  shotIndex: number
  scores: FrameScores
  overall: number
  feedback: string | null
  verdict: string
  retryAssetId: string | null
  createdAt: string
}

// ── Constants ───────────────────────────────────────────────────────────────

/** Max VLM calls per critique. Caps cost at ~$0.12 per critique. */
const DEFAULT_MAX_FRAMES = 12
const MIN_FRAMES = 3

/** Weighted overall score — hook retention dominates. */
const WEIGHTS: FrameScores = {
  hookRetention: 0.40,
  focalClarity: 0.25,
  visualComplexity: 0.15,
  cameraVelocity: 0.10,
  temporalCoherence: 0.10,
}

const PASS_THRESHOLD = 7.0
const RETRY_THRESHOLD = 4.0

// ── FFmpeg frame extraction ─────────────────────────────────────────────────

function runFfmpeg(args: string[], timeoutMs = 120_000): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', args, { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 }, (err) => {
      if (err) reject(new Error(`ffmpeg failed: ${err.message.slice(0, 200)}`))
      else resolve()
    })
  })
}

/**
 * Extract frames from a video into a temp directory.
 * Picks an fps that yields ~targetFrames frames for the clip duration.
 * Returns the list of JPEG paths sorted chronologically.
 */
async function extractFrames(
  videoPath: string,
  targetFrames: number,
): Promise<{ frames: string[]; dir: string; fps: number }> {
  const duration = await probeDuration(videoPath).catch(() => 0)
  if (duration <= 0) throw new Error('Could not probe video duration for frame extraction')

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rf-critique-'))
  // fps that yields targetFrames: targetFrames / duration, clamped to [0.25, 4]
  const fps = Math.min(4, Math.max(0.25, targetFrames / duration))
  const actualFrames = Math.min(targetFrames, Math.max(MIN_FRAMES, Math.ceil(duration * fps)))

  // Extract at chosen fps, scaled to 768px wide (enough for VLM, keeps payload small).
  await runFfmpeg([
    '-y', '-i', videoPath,
    '-vf', `fps=${fps.toFixed(3)},scale=768:-2`,
    '-q:v', '3',
    path.join(dir, 'frame_%04d.jpg'),
  ])

  const files = (await fsp.readdir(dir))
    .filter((f) => f.endsWith('.jpg'))
    .sort()
    .map((f) => path.join(dir, f))

  if (files.length === 0) throw new Error('Frame extraction produced no images')
  return { frames: files.slice(0, actualFrames), dir, fps }
}

// ── VLM scoring ─────────────────────────────────────────────────────────────

const SCORE_PROMPT = `You are a viral video critic. Score this frame on 5 axes (0-10, integers).

Return ONLY a JSON object, no markdown fences, no prose:
{"cameraVelocity":N,"visualComplexity":N,"focalClarity":N,"hookRetention":N,"temporalCoherence":N,"feedback":"one concrete improvement, max 15 words"}

Scoring rubric:
- cameraVelocity: motion energy vs shot intent (still=calm, pan=medium, zoom=high). High only if motion serves the story.
- visualComplexity: edge density + color variance. 0=blank wall, 10=rich detailed scene. Below 3 = boring.
- focalClarity: is the main subject in frame, centered enough, and sharp? 0=no subject, 10=perfect.
- hookRetention: would this frame stop a scroll within 1.5s? 0=boring, 10=can't look away.
- temporalCoherence: does lighting/subject match a typical prior shot? 0=jarring mismatch, 10=seamless.
- feedback: ONE concrete suggestion to improve the next generation, max 15 words.`

function parseScores(raw: string): FrameScores & { feedback: string } {
  // Strip markdown fences if the model added them.
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim()
  // Find the first { ... } block.
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end === -1) {
    return { ...defaultScores(), feedback: 'parse failed' }
  }
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1))
    const clamp = (n: unknown): number => {
      const v = typeof n === 'number' ? n : parseInt(String(n), 10)
      if (isNaN(v)) return 5
      return Math.max(0, Math.min(10, v))
    }
    return {
      cameraVelocity: clamp(obj.cameraVelocity),
      visualComplexity: clamp(obj.visualComplexity),
      focalClarity: clamp(obj.focalClarity),
      hookRetention: clamp(obj.hookRetention),
      temporalCoherence: clamp(obj.temporalCoherence),
      feedback: typeof obj.feedback === 'string' ? obj.feedback.slice(0, 200) : '',
    }
  } catch {
    return { ...defaultScores(), feedback: 'parse failed' }
  }
}

function defaultScores(): FrameScores {
  return {
    cameraVelocity: 5,
    visualComplexity: 5,
    focalClarity: 5,
    hookRetention: 5,
    temporalCoherence: 5,
  }
}

async function scoreFrame(jpegPath: string): Promise<FrameScores & { feedback: string }> {
  try {
    const zai = await getZai()
    const buf = await fsp.readFile(jpegPath)
    const b64 = buf.toString('base64')
    const response = await zai.chat.completions.createVision({
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: SCORE_PROMPT },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } },
          ],
        },
      ],
      thinking: { type: 'disabled' },
    })
    const content = response.choices[0]?.message?.content
    if (!content) return { ...defaultScores(), feedback: 'no response' }
    return parseScores(content)
  } catch (err) {
    console.error('[critic.scoreFrame] failed:', err instanceof Error ? err.message : err)
    return { ...defaultScores(), feedback: 'vlm call failed' }
  }
}

// ── Aggregation ─────────────────────────────────────────────────────────────

function median(nums: number[]): number {
  if (nums.length === 0) return 0
  const sorted = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function aggregateScores(frameResults: (FrameScores & { feedback: string })[]): {
  scores: FrameScores
  feedback: string
} {
  if (frameResults.length === 0) {
    return { scores: defaultScores(), feedback: 'no frames analyzed' }
  }
  const scores: FrameScores = {
    cameraVelocity: median(frameResults.map((f) => f.cameraVelocity)),
    visualComplexity: median(frameResults.map((f) => f.visualComplexity)),
    focalClarity: median(frameResults.map((f) => f.focalClarity)),
    hookRetention: median(frameResults.map((f) => f.hookRetention)),
    temporalCoherence: median(frameResults.map((f) => f.temporalCoherence)),
  }
  // Pick the most actionable feedback: prefer the one from the lowest-scoring frame.
  const worst = [...frameResults].sort(
    (a, b) =>
      b.hookRetention + b.focalClarity - (a.hookRetention + a.focalClarity),
  )[frameResults.length - 1]
  return { scores, feedback: worst?.feedback || 'no feedback' }
}

function computeOverall(scores: FrameScores): number {
  const w = WEIGHTS
  return Math.round(
    (scores.hookRetention * w.hookRetention +
      scores.focalClarity * w.focalClarity +
      scores.visualComplexity * w.visualComplexity +
      scores.cameraVelocity * w.cameraVelocity +
      scores.temporalCoherence * w.temporalCoherence) * 10,
  ) / 10
}

function verdictFor(overall: number): 'pass' | 'retry' | 'fail' {
  if (overall >= PASS_THRESHOLD) return 'pass'
  if (overall >= RETRY_THRESHOLD) return 'retry'
  return 'fail'
}

// ── Public API ──────────────────────────────────────────────────────────────

export interface RunCritiqueOptions {
  assetId: string
  shotIndex?: number
  maxFrames?: number
}

/**
 * Run a full critique pass on a video asset.
 * 1. Resolve the asset file path.
 * 2. Extract frames at adaptive fps.
 * 3. Score each frame via VLM.
 * 4. Aggregate and persist a Critique row.
 * Returns the CritiqueResult.
 */
export async function runCritique(opts: RunCritiqueOptions): Promise<CritiqueResult> {
  const { assetId, shotIndex = 0, maxFrames = DEFAULT_MAX_FRAMES } = opts

  const asset = await db.asset.findUnique({ where: { id: assetId } })
  if (!asset) throw new Error('Asset not found')
  if (!['generated_clip', 'rough_cut', 'source_video'].includes(asset.kind)) {
    throw new Error(`Cannot critique asset of kind "${asset.kind}" — expected a video`)
  }

  let absPath: string
  try {
    absPath = safeJoin(asset.storagePath)
  } catch {
    throw new Error('Asset path escapes storage root')
  }
  if (!fs.existsSync(absPath)) throw new Error('Asset file missing on disk')

  const { frames, dir, fps } = await extractFrames(absPath, maxFrames)
  try {
    // Score frames sequentially (VLM calls are cheap enough; parallel risks rate limits).
    const frameResults: (FrameScores & { feedback: string })[] = []
    for (const f of frames) {
      const r = await scoreFrame(f)
      frameResults.push(r)
    }

    const { scores, feedback } = aggregateScores(frameResults)
    const overall = computeOverall(scores)
    const verdict = verdictFor(overall)

    const row = await db.critique.create({
      data: {
        assetId,
        shotIndex,
        scoresJson: JSON.stringify(scores),
        overall,
        feedback,
        verdict,
      },
    })

    return {
      id: row.id,
      assetId,
      shotIndex,
      scores,
      overall,
      feedback,
      verdict,
      framesAnalyzed: frames.length,
      createdAt: row.createdAt.toISOString(),
    }
  } finally {
    // Clean up extracted frames.
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

/** Convert a Prisma Critique row to the DTO. */
export function critiqueToDto(row: {
  id: string
  assetId: string
  shotIndex: number
  scoresJson: string
  overall: number
  feedback: string | null
  verdict: string
  retryAssetId: string | null
  createdAt: Date
}): CritiqueDTO {
  let scores: FrameScores = defaultScores()
  try {
    scores = JSON.parse(row.scoresJson) as FrameScores
  } catch {
    /* keep defaults */
  }
  return {
    id: row.id,
    assetId: row.assetId,
    shotIndex: row.shotIndex,
    scores,
    overall: row.overall,
    feedback: row.feedback,
    verdict: row.verdict,
    retryAssetId: row.retryAssetId,
    createdAt: row.createdAt.toISOString(),
  }
}

/** Get the latest critique for an asset (or null). */
export async function getLatestCritiqueForAsset(assetId: string) {
  const row = await db.critique.findFirst({
    where: { assetId },
    orderBy: { createdAt: 'desc' },
  })
  return row ? critiqueToDto(row) : null
}

/** Mark a critique as having triggered a retry generation. */
export async function markRetryAsset(critiqueId: string, retryAssetId: string): Promise<void> {
  await db.critique.update({
    where: { id: critiqueId },
    data: { retryAssetId },
  })
}
