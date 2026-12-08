// ReelForge Studio — /api/brainstorm
//
// The AI Director: a conversational brainstorm partner that also returns
// structured video settings for auto-filling the Remix UI.
import { NextRequest, NextResponse } from 'next/server'
import { isAuthed } from '@/lib/studio/auth'
import { llmChat, type LlmMessage } from '@/lib/studio/ai'
import { STYLE_PRESETS, HOOK_TEMPLATES } from '@/lib/studio/presets'

export const dynamic = 'force-dynamic'

export interface DirectorSettings {
  presetId?: string
  style?: string
  duration?: number
  aspect?: '16:9' | '9:16' | '1:1'
  engine?: string
  motion?: 'kenburns' | 'zoom-in' | 'zoom-out' | 'pan-right' | 'pan-left'
  quality?: 'draft' | 'final'
  voiceoverEnabled?: boolean
  voiceoverText?: string
  context?: string
  hookTemplate?: string
  captions?: boolean
  exportAspect?: '16:9' | '9:16'
  optimizeCost?: boolean
}

interface BrainstormResponse {
  reply: string
  settings: DirectorSettings
}

const ENGINES = ['auto', 'zai-cinematic', 'wan-3.0', 'joypix-motion2']
const MOTIONS = ['kenburns', 'zoom-in', 'zoom-out', 'pan-right', 'pan-left']

function buildSystemPrompt(): string {
  const presetList = STYLE_PRESETS.map((p) => `- ${p.id}: ${p.label} (${p.style.slice(0, 60)}...)`).join('\n')
  const hookList = HOOK_TEMPLATES.map((h) => `- ${h.id}`).join('\n')
  return `You are the AI Director inside ReelForge Studio, a viral video production workbench. You brainstorm scripts and configure the studio's settings.

When the user describes an idea, you:
1. Reply conversationally with a short creative pitch and the full voiceover script.
2. Extract structured settings that map to the studio's UI.

You MUST respond with ONLY a valid JSON object (no markdown fences, no extra text) in this exact shape:
{
  "reply": "Your conversational response. Include the full voiceover script here, written as spoken lines.",
  "settings": {
    "presetId": "one of the style preset ids below, or empty string for custom",
    "style": "the visual style prompt string. If presetId is set, use that preset's style. Otherwise describe the custom look.",
    "duration": 5,
    "aspect": "16:9",
    "engine": "auto",
    "motion": "kenburns",
    "quality": "draft",
    "voiceoverEnabled": true,
    "voiceoverText": "the exact words the narrator/character says",
    "context": "specific visual actions, scene details, camera notes",
    "hookTemplate": "one of the hook ids below, or empty string",
    "captions": false,
    "exportAspect": "16:9",
    "optimizeCost": true
  }
}

Rules:
- duration: integer 3-60 (Wan engine caps at 30).
- aspect: "16:9" for YouTube/landscape, "9:16" for TikTok/Reels/Shorts, "1:1" for square.
- engine: "auto" is safest. "zai-cinematic" is cheapest. "wan-3.0" is best quality. "joypix-motion2" for lip-sync.
- quality: "draft" for testing, "final" for publishing.
- optimizeCost: true when the user wants to save money, false when they want max quality.
- exportAspect should usually match aspect.
- If the user doesn't specify something, pick a sensible default rather than leaving it out.
- The reply should be warm, brief, and end with the complete voiceover script.

Available style presets:
${presetList}

Available hook templates:
${hookList}

Available engines: ${ENGINES.join(', ')}
Available motions: ${MOTIONS.join(', ')}`
}

function parseBrainstorm(raw: string): BrainstormResponse | null {
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end === -1) return null
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1)) as BrainstormResponse
    if (typeof obj.reply !== 'string') return null
    if (typeof obj.settings !== 'object' || obj.settings === null) return null
    return obj
  } catch {
    return null
  }
}

function sanitizeSettings(s: DirectorSettings): DirectorSettings {
  const out: DirectorSettings = {}
  if (typeof s.presetId === 'string' && STYLE_PRESETS.some((p) => p.id === s.presetId)) {
    out.presetId = s.presetId
  }
  if (typeof s.style === 'string' && s.style.length > 3) out.style = s.style.slice(0, 2000)
  if (typeof s.duration === 'number' && s.duration >= 3 && s.duration <= 60) {
    out.duration = Math.round(s.duration)
  }
  if (s.aspect === '16:9' || s.aspect === '9:16' || s.aspect === '1:1') out.aspect = s.aspect
  if (typeof s.engine === 'string' && ENGINES.includes(s.engine)) out.engine = s.engine
  if (typeof s.motion === 'string' && MOTIONS.includes(s.motion)) {
    out.motion = s.motion as DirectorSettings['motion']
  }
  if (s.quality === 'draft' || s.quality === 'final') out.quality = s.quality
  if (typeof s.voiceoverEnabled === 'boolean') out.voiceoverEnabled = s.voiceoverEnabled
  if (typeof s.voiceoverText === 'string') out.voiceoverText = s.voiceoverText.slice(0, 4000)
  if (typeof s.context === 'string') out.context = s.context.slice(0, 4000)
  if (typeof s.hookTemplate === 'string' && HOOK_TEMPLATES.some((h) => h.id === s.hookTemplate)) {
    out.hookTemplate = s.hookTemplate
  }
  if (typeof s.captions === 'boolean') out.captions = s.captions
  if (s.exportAspect === '16:9' || s.exportAspect === '9:16') out.exportAspect = s.exportAspect
  if (typeof s.optimizeCost === 'boolean') out.optimizeCost = s.optimizeCost
  return out
}

export async function POST(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  try {
    const body = (await req.json().catch(() => ({}))) as {
      message?: string
      history?: Array<{ role?: string; content?: string }>
    }
    if (!body.message || !body.message.trim()) {
      return NextResponse.json({ error: 'message is required' }, { status: 400 })
    }

    const messages: LlmMessage[] = [
      { role: 'assistant', content: buildSystemPrompt() },
    ]
    const history = (body.history || [])
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-6)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content!.slice(0, 2000) }))
    messages.push(...history)
    messages.push({ role: 'user', content: body.message.slice(0, 4000) })

    const raw = await llmChat(messages, { retries: 1 })
    if (!raw) {
      return NextResponse.json({ error: 'The Director is unavailable (LLM returned nothing)' }, { status: 502 })
    }

    const parsed = parseBrainstorm(raw)
    if (!parsed) {
      return NextResponse.json({
        reply: raw.slice(0, 2000),
        settings: {},
      })
    }

    return NextResponse.json({
      reply: parsed.reply,
      settings: sanitizeSettings(parsed.settings),
    })
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Brainstorm failed' },
      { status: 500 },
    )
  }
}
