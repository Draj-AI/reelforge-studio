// ReelForge Studio — Automated Sound Stage design.
//
// Analyzes the script + shot list via LLM to produce a layered cue sheet
// (beds, Foley, stings, pacing cuts), then renders the cues into a single
// mixed audio bed via ffmpeg, and finally mixes the bed into the rough cut.
//
// Cue sheet schema:
//   [{ t: 0.0, layer: 'bed'|'foley'|'sting', assetId: '...', volume: 0.3, duration: 30 }]
//
// The LLM picks from the user's uploaded audio assets (kind='audio'). If no
// audio assets exist, the cue sheet will be empty and the sound stage is a
// no-op (the rough cut keeps its original audio).
import path from 'path'
import os from 'os'
import fs from 'fs'
import fsp from 'fs/promises'
import { execFile } from 'child_process'
import { db } from '@/lib/db'
import { safeJoin, createAsset } from './storage'
import { probeDuration } from './ffmpeg'
import { llmChat } from './ai'
import { DATA_DIR } from './config'

// ── Types ───────────────────────────────────────────────────────────────────

export type CueLayer = 'bed' | 'foley' | 'sting'

export interface Cue {
  t: number        // start time in seconds
  layer: CueLayer
  assetId: string  // references Asset table (kind='audio')
  volume: number   // 0..1
  duration?: number // optional: trim the cue to N seconds
}

export interface CueSheet {
  roughCutId: string
  cues: Cue[]
  description: string  // LLM's one-line summary of the sound design
}

export interface SoundstageResult {
  cueSheetId: string
  bedAssetId: string | null  // the mixed bed audio asset (null if no cues)
  roughCutId: string
  cueCount: number
}

// ── Cue sheet generation (LLM) ──────────────────────────────────────────────

const CUE_PROMPT = `You are a sound designer for viral short-form video. Design a layered sound stage for this video.

Given:
- The script (VIDEO.md)
- The shot list with timestamps
- The available audio assets (each has an id, name, and kind: bed|foley|sting|music)

Return ONLY a JSON object, no markdown fences:
{"description":"one line sound design summary","cues":[{"t":0.0,"layer":"bed","assetId":"...","volume":0.3,"duration":30},{"t":2.5,"layer":"foley","assetId":"...","volume":0.6}]}

Rules:
- "bed" layer: continuous ambient/drone that runs under the whole video. Pick ONE bed asset, place it at t=0 with volume 0.2-0.4 and duration = full video length.
- "foley" layer: sound effects tied to visual actions (whooshes, clicks, footsteps). Place at the exact timestamp the action happens. Volume 0.5-0.8.
- "sting" layer: impact hits at dramatic moments (hook, punchline, transition). Volume 0.7-1.0. Max 3 stings.
- Use ONLY the assetIds listed in the available assets. If no assets are available, return {"description":"no audio library","cues":[]}.
- Keep total cues under 12.`

interface AudioAssetOption {
  id: string
  name: string
  kind: string
  mimeType: string
}

interface ShotForCue {
  id: string
  timeSec?: number
  description: string
}

/**
 * Generate a cue sheet by asking the LLM to design the sound stage.
 * Reads the rough cut's VIDEO.md + shot list + available audio assets.
 */
export async function generateCueSheet(
  roughCutId: string,
): Promise<CueSheet> {
  // 1. Fetch the rough cut asset + its breakdown.
  const roughCut = await db.asset.findUnique({ where: { id: roughCutId } })
  if (!roughCut) throw new Error('Rough cut asset not found')
  if (roughCut.kind !== 'rough_cut') {
    throw new Error(`Asset ${roughCutId} is not a rough_cut (got ${roughCut.kind})`)
  }

  // Find the breakdown whose jobId matches, or any breakdown.
  const breakdown = await db.breakdown.findFirst({
    where: { jobId: roughCut.jobId ?? undefined },
  })

  let videoMd = ''
  let shots: ShotForCue[] = []
  if (breakdown) {
    videoMd = breakdown.videoMd
    try {
      const parsed = JSON.parse(breakdown.shots) as Array<{ id: string; startSec?: number; description?: string; visualDescription?: string }>
      shots = parsed.map((s) => ({
        id: s.id,
        timeSec: s.startSec,
        description: s.description || s.visualDescription || '',
      }))
    } catch {
      /* ignore */
    }
  }

  // 2. Fetch available audio assets.
  const audioAssets = await db.asset.findMany({
    where: { kind: 'audio', deletedAt: null },
    select: { id: true, storagePath: true, mimeType: true, provenance: true },
    take: 50,
  })
  const options: AudioAssetOption[] = audioAssets.map((a) => ({
    id: a.id,
    name: path.basename(a.storagePath),
    kind: 'audio',
    mimeType: a.mimeType,
  }))

  // 3. Ask the LLM to design the cue sheet.
  const userPrompt = `${CUE_PROMPT}

--- SCRIPT (VIDEO.md) ---
${videoMd.slice(0, 3000)}

--- SHOTS ---
${JSON.stringify(shots.slice(0, 12)).slice(0, 2000)}

--- AVAILABLE AUDIO ASSETS ---
${options.length > 0 ? JSON.stringify(options.map((o) => ({ id: o.id, name: o.name }))) : '[]'}`

  const raw = await llmChat(
    [
      { role: 'assistant', content: 'You are a sound designer. Return only the JSON cue sheet.' },
      { role: 'user', content: userPrompt },
    ],
    { retries: 1 },
  )

  if (!raw) {
    return { roughCutId, cues: [], description: 'LLM returned no response' }
  }

  return parseCueSheet(raw, roughCutId, options)
}

function parseCueSheet(
  raw: string,
  roughCutId: string,
  options: AudioAssetOption[],
): CueSheet {
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end === -1) {
    return { roughCutId, cues: [], description: 'parse failed' }
  }
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1)) as {
      description?: string
      cues?: Array<{ t?: number; layer?: string; assetId?: string; volume?: number; duration?: number }>
    }
    const validAssetIds = new Set(options.map((o) => o.id))
    const validLayers = new Set(['bed', 'foley', 'sting'])
    const cues: Cue[] = (obj.cues || [])
      .filter((c) => c.assetId && validAssetIds.has(c.assetId))
      .filter((c) => c.layer && validLayers.has(c.layer))
      .map((c) => ({
        t: Math.max(0, typeof c.t === 'number' ? c.t : 0),
        layer: c.layer as CueLayer,
        assetId: c.assetId!,
        volume: Math.min(1, Math.max(0, typeof c.volume === 'number' ? c.volume : 0.5)),
        duration: typeof c.duration === 'number' ? c.duration : undefined,
      }))
      .slice(0, 12)
    return {
      roughCutId,
      cues,
      description: typeof obj.description === 'string' ? obj.description : '',
    }
  } catch {
    return { roughCutId, cues: [], description: 'parse failed' }
  }
}

// ── Bed rendering (ffmpeg) ───────────────────────────────────────────────────

function runFfmpeg(args: string[], timeoutMs = 300_000): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', args, { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 }, (err) => {
      if (err) reject(new Error(`ffmpeg failed: ${err.message.slice(0, 200)}`))
      else resolve()
    })
  })
}

/**
 * Render a cue sheet into a single mixed audio bed (MP3).
 * Each cue is delayed to its start time, volume-adjusted, and optionally trimmed.
 * All cues are mixed together via amix.
 *
 * Returns the path to the rendered bed MP3.
 */
export async function renderSoundstageBed(
  cues: Cue[],
  totalDurationSec: number,
): Promise<string | null> {
  if (cues.length === 0) return null

  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rf-soundstage-'))
  const bedPath = path.join(workDir, 'soundstage_bed.mp3')

  // Pre-resolve all asset paths.
  const resolved: Array<{ cue: Cue; absPath: string; index: number }> = []
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i]
    const assetRow = await db.asset.findUnique({ where: { id: cue.assetId } })
    if (!assetRow) continue
    let abs: string
    try {
      abs = safeJoin(assetRow.storagePath)
    } catch {
      continue
    }
    if (!fs.existsSync(abs)) continue
    resolved.push({ cue, absPath: abs, index: i })
  }

  if (resolved.length === 0) return null

  // Build ffmpeg command: each cue is an input.
  const args: string[] = ['-y', '-v', 'error']
  for (const r of resolved) {
    args.push('-i', r.absPath)
  }

  // Build filter: delay + volume + optional trim for each input, then amix.
  const filterParts: string[] = []
  for (const r of resolved) {
    const delayMs = Math.round(r.cue.t * 1000)
    const vol = r.cue.volume
    const trimPart = r.cue.duration ? `,atrim=duration=${r.cue.duration}` : ''
    filterParts.push(
      `[${r.index}:a:0]adelay=${delayMs}|${delayMs},volume=${vol}${trimPart}[c${r.index}]`,
    )
  }
  const mixInputs = resolved.map((r) => `[c${r.index}]`).join('')
  filterParts.push(
    `${mixInputs}amix=inputs=${resolved.length}:duration=longest:dropout_transition=2[bed]`,
  )
  args.push('-filter_complex', filterParts.join(';'))
  args.push('-map', '[bed]')
  args.push('-c:a', 'libmp3lame', '-b:a', '192k')
  args.push('-t', String(Math.ceil(totalDurationSec)))
  args.push(bedPath)

  await runFfmpeg(args)
  return bedPath
}

// ── Orchestration ───────────────────────────────────────────────────────────

/**
 * Run the full sound stage pipeline on a rough cut:
 * 1. Generate cue sheet (LLM).
 * 2. Render the cues into a bed MP3 (ffmpeg).
 * 3. Save the bed as an Asset.
 * 4. Save the cue sheet + bed assetId to the SoundCue table.
 *
 * Does NOT mix the bed into the rough cut — that's a separate step so the user
 * can preview the bed before committing. Use mixBedIntoRoughCut() for that.
 */
export async function runSoundstage(roughCutId: string): Promise<SoundstageResult> {
  const roughCut = await db.asset.findUnique({ where: { id: roughCutId } })
  if (!roughCut) throw new Error('Rough cut not found')

  const cueSheet = await generateCueSheet(roughCutId)

  let bedAssetId: string | null = null
  if (cueSheet.cues.length > 0) {
    const roughAbs = safeJoin(roughCut.storagePath)
    const duration = await probeDuration(roughAbs).catch(() => 30)
    const bedPath = await renderSoundstageBed(cueSheet.cues, duration)
    if (bedPath) {
      // Save the bed as an audio asset.
      const bedBuf = await fsp.readFile(bedPath)
      const relPath = `audio/soundstage_bed_${Date.now()}.mp3`
      const absPath = path.join(DATA_DIR, relPath)
      await fsp.mkdir(path.dirname(absPath), { recursive: true })
      await fsp.writeFile(absPath, bedBuf)
      bedAssetId = await createAsset({
        jobId: roughCut.jobId ?? undefined,
        kind: 'audio',
        relPath,
        absPath,
        mimeType: 'audio/mpeg',
        provenance: { engine: 'soundstage', cueCount: cueSheet.cues.length },
      })
      // Clean up temp.
      await fsp.rm(path.dirname(bedPath), { recursive: true, force: true }).catch(() => {})
    }
  }

  const row = await db.soundCue.create({
    data: {
      roughCutId,
      cuesJson: JSON.stringify(cueSheet),
      bedAssetId,
    },
  })

  return {
    cueSheetId: row.id,
    bedAssetId,
    roughCutId,
    cueCount: cueSheet.cues.length,
  }
}

/** Mix a rendered soundstage bed into the rough cut video. */
export async function mixBedIntoRoughCut(
  roughCutId: string,
  bedAssetId: string,
  bedVolume = 0.35,
): Promise<string> {
  const roughCut = await db.asset.findUnique({ where: { id: roughCutId } })
  if (!roughCut) throw new Error('Rough cut not found')
  const bedAsset = await db.asset.findUnique({ where: { id: bedAssetId } })
  if (!bedAsset) throw new Error('Bed asset not found')

  const roughAbs = safeJoin(roughCut.storagePath)
  const bedAbs = safeJoin(bedAsset.storagePath)
  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rf-mix-'))
  const outPath = path.join(workDir, 'rough_soundstage.mp4')

  const dur = await probeDuration(roughAbs).catch(() => 30)
  const v = Math.min(1, Math.max(0, bedVolume))

  await runFfmpeg([
    '-y', '-v', 'error',
    '-i', roughAbs,
    '-stream_loop', '-1', '-i', bedAbs,
    '-filter_complex',
    `[0:a:0]volume=1.0[va];[1:a:0]volume=${v}[ba];[va][ba]amix=inputs=2:duration=first:dropout_transition=3[aout]`,
    '-map', '0:v:0', '-map', '[aout]',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
    '-t', String(Math.max(1, dur)),
    '-movflags', '+faststart',
    outPath,
  ])

  // Save as a new rough_cut asset.
  const buf = await fsp.readFile(outPath)
  const relPath = `roughcuts/soundstage_${Date.now()}.mp4`
  const absPath = path.join(DATA_DIR, relPath)
  await fsp.mkdir(path.dirname(absPath), { recursive: true })
  await fsp.writeFile(absPath, buf)
  const newAssetId = await createAsset({
    jobId: roughCut.jobId ?? undefined,
    kind: 'rough_cut',
    relPath,
    absPath,
    mimeType: 'video/mp4',
    provenance: { engine: 'soundstage', bedAssetId, bedVolume: v },
  })
  await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {})
  return newAssetId
}
