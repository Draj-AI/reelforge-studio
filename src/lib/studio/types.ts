// ReelForge Studio — frozen shared contracts (see DESIGN.md §4).
// Do not rename without a SPEC.md change.

export type JobType = 'ingest' | 'analyze' | 'generate' | 'assemble'
export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed'
export type AssetKind =
  | 'source_video'
  | 'keyframe'
  | 'still'
  | 'generated_clip'
  | 'audio'
  | 'rough_cut'
  | 'video_md'
export type EngineId =
  | 'zai-cinematic'
  | 'kling-2.5'
  | 'seedance-flash'
  | 'runway-gen4'
  | 'wan-3.0'
  | 'joypix-motion2'
export type Aspect = '16:9' | '9:16' | '1:1'
export type Quality = 'draft' | 'final'
export type MotionPreset = 'kenburns' | 'zoom-in' | 'zoom-out' | 'pan-right' | 'pan-left'

/** One shot in a VIDEO.md breakdown. */
export interface Shot {
  shotId: string
  start: number
  end: number
  subject: string
  action: string
  setting: string
  camera: string
  lighting: string
  mood: string
  dialogueHint?: string
  remakePrompt: string
  keyframeAssetId?: string
  frameDescription?: string
}

export interface VideoMeta {
  duration: number
  width: number
  height: number
  fps: number
  hasAudio: boolean
  sizeBytes: number
}

export interface GenerateParams {
  imagePrompt: string
  videoPrompt: string
  negativePrompt?: string
  duration: number
  aspect: Aspect
  quality: Quality
  motion: MotionPreset
  dialogue?: string
  voice?: string
}

export interface EngineContext {
  workDir: string
  stillPath?: string
  /** Asset id of the anchor still (so engines that need a public image URL can build one). */
  stillAssetId?: string
  /** Public base URL of the app (PUBLIC_BASE_URL), for engines that fetch inputs by URL. */
  publicBaseUrl?: string
  onProgress?: (stage: string, progress?: number) => Promise<void> | void
}

export interface EngineResult {
  clipPath: string
  mimeType: string
  engineParams: Record<string, unknown>
  costUsd: number
  notes?: string
}

export interface EngineAvailability {
  available: boolean
  reason: string
}

export interface VideoEngine {
  id: EngineId
  label: string
  description: string
  needsKey: boolean
  rateDescription: string
  isAvailable(): EngineAvailability
  estimateCostUsd(params: GenerateParams): number
  generate(params: GenerateParams, ctx: EngineContext): Promise<EngineResult>
}

// ── Job payloads (serialized as JSON strings in the DB) ─────────────────────

export interface IngestPayload {
  sourceUrl?: string
  originalFilename?: string
  /** Set by the upload route, which writes the file before enqueueing. */
  savedRelPath?: string
}

export interface AnalyzePayload {
  assetId: string
}

export interface VoiceoverConfig {
  enabled: boolean
  text?: string
  voice?: string
}

export interface GenerateJobPayload {
  breakdownId: string
  shotId: string
  shotIndex: number
  style: string
  context?: string
  engine: EngineId
  aspect: Aspect
  duration: number
  quality: Quality
  motion: MotionPreset
  voiceover: VoiceoverConfig
  batchId: string
  /** Locked character reference — reuse this still/keyframe instead of generating a new anchor. */
  referenceAssetId?: string
  hookDialogue?: string
  hookPromptPrefix?: string
}

export interface AssemblePayload {
  batchId: string
  /** Explicit shot order (shotIds in the user's drag order). Falls back to shotIndex. */
  shotOrder?: string[]
  /** Transition between clips: hard cut or crossfade. */
  transition?: 'cut' | 'fade'
  fadeSec?: number
  /** Music bed asset (audio kind) mixed under the rough cut at `musicVolume`. */
  musicAssetId?: string
  musicVolume?: number
  captions?: boolean
  exportAspect?: '16:9' | '9:16'
  captionData?: Array<{ text: string; startSec: number; endSec: number }>
}

export interface IngestJobResult {
  assetId: string
}

export interface AnalyzeJobResult {
  breakdownId: string
  assetId: string
  shotCount: number
}

export interface GenerateJobResult {
  assetId: string
}

export interface AssembleJobResult {
  assetId: string
}

// ── Asset provenance (generated clips) ──────────────────────────────────────

export interface Provenance {
  sourceShotId?: string
  breakdownId?: string
  style?: string
  context?: string
  imagePrompt?: string
  videoPrompt?: string
  dialogue?: string
  engine?: EngineId
  engineParams?: Record<string, unknown>
  costUsd?: number
  est?: boolean
  batchId?: string
  clipAssetIds?: string[]
  generatedAt?: string
  /** Character reference asset used instead of a freshly generated anchor still. */
  referenceAssetId?: string
  hookDialogue?: string
  hookPromptPrefix?: string
}

// ── Client-facing DTOs ───────────────────────────────────────────────────────

export interface JobDTO {
  id: string
  type: JobType
  status: JobStatus
  stage: string | null
  progress: number
  payload: Record<string, unknown>
  result: Record<string, unknown> | null
  error: string | null
  costUsd: number
  createdAt: string
  updatedAt: string
}

export interface AssetDTO {
  id: string
  kind: AssetKind
  mimeType: string
  sizeBytes: number
  meta: Record<string, unknown> | null
  provenance: Provenance | null
  createdAt: string
  deletedAt?: string | null
}

export interface BreakdownDTO {
  id: string
  sourceAssetId: string
  title: string | null
  videoMd: string
  shots: Shot[]
  createdAt: string
  deletedAt?: string | null
}

export interface EngineStatusDTO {
  id: EngineId
  label: string
  description: string
  needsKey: boolean
  rateDescription: string
  available: boolean
  reason: string
}

export interface StatusDTO {
  version: string
  capabilities: {
    ffmpeg: string | null
    ffprobe: string | null
    ytDlp: string | null
    llm: boolean
    vision: boolean
    image: boolean
    tts: boolean
    asr: boolean
  }
  engines: EngineStatusDTO[]
  costCapUsd: number
  authRequired: boolean
  counts: {
    jobs: number
    assets: number
    clips: number
    breakdowns: number
    roughCuts: number
    spendUsd: number
    storageBytes: number
  }
}
