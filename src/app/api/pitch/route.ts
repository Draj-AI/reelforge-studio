// ReelForge Studio — /api/pitch
//
// The "Creative Director Agent": takes a news story (or any premise) plus a
// narrative persona, pulls the user's style library (built-in presets +
// extracted CustomPresets from uploaded videos), and generates N distinct
// pitch options — each combining a visual style + a script written in the
// persona's voice.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { llmChat } from '@/lib/studio/ai'
import { STYLE_PRESETS } from '@/lib/studio/presets'
import { NARRATIVE_PERSONAS, getPersona } from '@/lib/studio/personas'

export const dynamic = 'force-dynamic'

export interface Pitch {
  styleName: string
  stylePrompt: string
  script: string
  hookLine: string
  personaVibe: string
  duration: number
  aspect: '16:9' | '9:16' | '1:1'
}

export async function POST(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  try {
    const body = (await req.json().catch(() => ({}))) as {
      premise?: string
      personaId?: string
      count?: number
    }
    if (!body.premise || !body.premise.trim()) {
      return NextResponse.json({ error: 'premise is required' }, { status: 400 })
    }
    const premise = body.premise.slice(0, 3000)
    const persona = body.personaId ? getPersona(body.personaId) : null
    const count = Math.min(10, Math.max(3, body.count || 10))

    // 1. Build the style library: built-in presets + user's extracted presets.
    const customPresets = await db.customPreset
      .findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
      })
      .catch(() => [])

    const styleLibrary = [
      ...STYLE_PRESETS.map((p) => ({ name: p.label, prompt: p.style.slice(0, 200) })),
      ...customPresets.map((p) => ({ name: `⭐ ${p.name}`, prompt: p.prompt.slice(0, 200) })),
    ]
    const styleList = styleLibrary.map((s) => `- ${s.name}`).join('\n')

    // 2. Build the LLM prompt.
    const personaSection = persona
      ? `You MUST write every script in this narrative voice:\n"${persona.systemPrompt}"`
      : 'Write in a varied mix of comedic, dramatic, and satirical voices.'

    const systemPrompt = `You are a viral video Creative Director generating pitch options for a client.

${personaSection}

Here is the premise (a news story or idea):
"${premise}"

Here is the available visual style library:
${styleList}

Generate exactly ${count} COMPLETELY DIFFERENT pitch options. Each pitch must:
1. Pick a different visual style from the library (spread them out — don't repeat).
2. Write a short, punchy voiceover script (max 30 words) in the persona's voice.
3. Include a scroll-stopping hook line (the first 3 words the viewer sees/hears).
4. Suggest a duration (5-20s) and aspect ratio based on the platform fit.

Return ONLY valid JSON, no markdown fences:
{
  "pitches": [
    {
      "styleName": "exact style name from the library",
      "stylePrompt": "the style's prompt string (copy it from the library)",
      "script": "the voiceover script",
      "hookLine": "the hook, max 6 words",
      "personaVibe": "one word describing the energy",
      "duration": 10,
      "aspect": "9:16"
    }
  ]
}`

    // 3. Ask the LLM.
    const raw = await llmChat(
      [
        { role: 'assistant', content: 'You are a viral video Creative Director. Return only the JSON.' },
        { role: 'user', content: systemPrompt },
      ],
      { retries: 1 },
    )

    if (!raw) {
      return NextResponse.json({ error: 'The Creative Director is unavailable' }, { status: 502 })
    }

    // 4. Parse + sanitize.
    let pitches: Pitch[] = []
    try {
      const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim()
      const start = cleaned.indexOf('{')
      const end = cleaned.lastIndexOf('}')
      if (start !== -1 && end !== -1) {
        const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { pitches?: unknown[] }
        const list = Array.isArray(parsed.pitches) ? parsed.pitches : []
        const validStyles = new Set(styleLibrary.map((s) => s.name))
        pitches = list
          .filter((p): p is Record<string, unknown> => typeof p === 'object' && p !== null)
          .map((p) => ({
            styleName: typeof p.styleName === 'string' ? p.styleName.slice(0, 120) : '',
            stylePrompt: typeof p.stylePrompt === 'string' ? p.stylePrompt.slice(0, 2000) : '',
            script: typeof p.script === 'string' ? p.script.slice(0, 2000) : '',
            hookLine: typeof p.hookLine === 'string' ? p.hookLine.slice(0, 80) : '',
            personaVibe: typeof p.personaVibe === 'string' ? p.personaVibe.slice(0, 40) : '',
            duration:
              typeof p.duration === 'number' ? Math.max(3, Math.min(30, Math.round(p.duration))) : 10,
            aspect: p.aspect === '9:16' || p.aspect === '1:1' ? p.aspect : '16:9',
          }))
          .filter((p) => p.script.length > 0)
          .slice(0, count)
        // Fix style names that don't exactly match the library (LLM typos).
        for (const p of pitches) {
          if (!validStyles.has(p.styleName)) {
            const fuzzy = styleLibrary.find((s) =>
              p.styleName.toLowerCase().includes(s.name.toLowerCase().replace('⭐ ', '')) ||
              s.name.toLowerCase().includes(p.styleName.toLowerCase().replace('⭐ ', '')),
            )
            if (fuzzy) p.styleName = fuzzy.name
          }
          // If the stylePrompt is empty, look it up from the library.
          if (!p.stylePrompt) {
            const match = styleLibrary.find((s) => s.name === p.styleName)
            if (match) p.stylePrompt = match.prompt
          }
        }
      }
    } catch {
      /* fall through with empty pitches */
    }

    if (pitches.length === 0) {
      return NextResponse.json(
        { error: 'Could not parse pitches — try again' },
        { status: 502 },
      )
    }

    return NextResponse.json({
      premise,
      persona: persona ? { id: persona.id, label: persona.label } : null,
      pitches,
    })
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Pitch generation failed' },
      { status: 500 },
    )
  }
}

/** GET — list available personas (for the UI dropdown). */
export async function GET(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  return NextResponse.json({
    personas: NARRATIVE_PERSONAS.map((p) => ({
      id: p.id,
      label: p.label,
      description: p.description,
    })),
  })
}
