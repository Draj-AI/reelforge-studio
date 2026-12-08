// ReelForge Studio — /api/extract-prompt
//
// The "Visual DNA Extractor": takes a breakdown (from an uploaded video),
// reads every shot description + the VIDEO.md, and asks the LLM to
// reverse-engineer the Master Prompt that would recreate that exact
// production quality (lighting, camera, grading, mood).
//
// Optionally saves the result directly into the CustomPreset library so it
// appears in the Remix style dropdown for future videos.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { llmChat } from '@/lib/studio/ai'
import type { Shot } from '@/lib/studio/types'

export const dynamic = 'force-dynamic'

const EXTRACT_PROMPT = `You are a master AI prompt engineer specializing in video generation prompts.

Below are shot-by-shot descriptions from an analyzed video (frame descriptions, camera notes, lighting, mood, and the full VIDEO.md script).

Your job: reverse-engineer the single, highly-detailed "Master Prompt" that would generate a video with this EXACT visual style, lighting, camera quality, and mood.

Include technical terms:
- Camera: lens type (35mm, 85mm, anamorphic), angle (low, high, dutch), movement (tracking, dolly, handheld)
- Lighting: setup (three-point, Rembrandt, neon, natural), quality (hard, soft, moody)
- Color grading: palette, contrast, saturation level
- Style: film stock, era, aesthetic movement, render quality
- Mood: emotional tone words

Also reverse-engineer a short "style tag" (2-4 words) that names this look.

Return ONLY valid JSON, no markdown:
{
  "styleTag": "short name like 'Neon Noir 80s'",
  "masterPrompt": "the complete, highly-detailed master prompt (100-200 words)",
  "shotPrompts": ["per-shot prompts if multiple distinct shots exist, otherwise empty array"],
  "cameraNotes": "camera + lens summary",
  "lightingNotes": "lighting summary",
  "gradingNotes": "color grading summary"
}`

export async function POST(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  try {
    const body = (await req.json().catch(() => ({}))) as {
      breakdownId?: string
      save?: boolean
      name?: string
    }
    if (!body.breakdownId) {
      return NextResponse.json({ error: 'breakdownId is required' }, { status: 400 })
    }

    // 1. Load the breakdown + parse shots.
    const breakdown = await db.breakdown.findUnique({
      where: { id: body.breakdownId },
    })
    if (!breakdown) {
      return NextResponse.json({ error: 'Breakdown not found' }, { status: 404 })
    }

    let shots: Shot[] = []
    try {
      shots = JSON.parse(breakdown.shots)
    } catch {
      /* ignore */
    }

    if (shots.length === 0 && !breakdown.videoMd) {
      return NextResponse.json(
        { error: 'This breakdown has no shot descriptions or VIDEO.md to analyze' },
        { status: 400 },
      )
    }

    // 2. Build the analysis input: per-shot details + the full VIDEO.md.
    const shotDetails = shots
      .map((s, i) => {
        const parts = [
          `Shot ${i + 1}:`,
          s.frameDescription ? `Frame: ${s.frameDescription}` : '',
          s.subject ? `Subject: ${s.subject}` : '',
          s.action ? `Action: ${s.action}` : '',
          s.camera ? `Camera: ${s.camera}` : '',
          s.lighting ? `Lighting: ${s.lighting}` : '',
          s.mood ? `Mood: ${s.mood}` : '',
          s.setting ? `Setting: ${s.setting}` : '',
        ].filter(Boolean)
        return parts.join(' ')
      })
      .join('\n')

    const userContent = `${EXTRACT_PROMPT}

--- SHOT-BY-SHOT ANALYSIS ---
${shotDetails.slice(0, 4000)}

--- FULL VIDEO.MD SCRIPT ---
${breakdown.videoMd.slice(0, 3000)}`

    // 3. Ask the LLM to reverse-engineer the prompt.
    const raw = await llmChat(
      [
        { role: 'assistant', content: 'You are a master prompt engineer. Return only the JSON.' },
        { role: 'user', content: userContent },
      ],
      { retries: 1 },
    )

    if (!raw) {
      return NextResponse.json(
        { error: 'The LLM could not analyze this breakdown' },
        { status: 502 },
      )
    }

    // 4. Parse the response.
    let extracted = {
      styleTag: '',
      masterPrompt: '',
      shotPrompts: [] as string[],
      cameraNotes: '',
      lightingNotes: '',
      gradingNotes: '',
    }
    try {
      const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim()
      const start = cleaned.indexOf('{')
      const end = cleaned.lastIndexOf('}')
      if (start !== -1 && end !== -1) {
        const parsed = JSON.parse(cleaned.slice(start, end + 1))
        extracted = {
          styleTag: typeof parsed.styleTag === 'string' ? parsed.styleTag.slice(0, 100) : '',
          masterPrompt:
            typeof parsed.masterPrompt === 'string' ? parsed.masterPrompt.slice(0, 2000) : '',
          shotPrompts: Array.isArray(parsed.shotPrompts)
            ? parsed.shotPrompts.filter((p: unknown) => typeof p === 'string').slice(0, 10)
            : [],
          cameraNotes: typeof parsed.cameraNotes === 'string' ? parsed.cameraNotes.slice(0, 300) : '',
          lightingNotes:
            typeof parsed.lightingNotes === 'string' ? parsed.lightingNotes.slice(0, 300) : '',
          gradingNotes:
            typeof parsed.gradingNotes === 'string' ? parsed.gradingNotes.slice(0, 300) : '',
        }
      }
    } catch {
      // Fallback: use the raw response as the master prompt.
      extracted.masterPrompt = raw.slice(0, 2000)
    }

    if (!extracted.masterPrompt) {
      return NextResponse.json(
        { error: 'The extraction produced no prompt — try again' },
        { status: 502 },
      )
    }

    // 5. Optionally save to the CustomPreset library.
    let savedPresetId: string | null = null
    if (body.save) {
      const name = (body.name || extracted.styleTag || `Extracted ${new Date().toISOString().slice(0, 10)}`).slice(0, 120)
      const row = await db.customPreset.create({
        data: {
          name,
          prompt: extracted.masterPrompt.slice(0, 2000),
          motion: 'kenburns',
          category: 'extracted',
        },
      })
      savedPresetId = row.id
    }

    return NextResponse.json({
      breakdownId: body.breakdownId,
      breakdownTitle: breakdown.title,
      extracted,
      savedPresetId,
    })
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Extraction failed' },
      { status: 500 },
    )
  }
}
