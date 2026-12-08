import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { runSoundstage, mixBedIntoRoughCut, type CueSheet } from '@/lib/studio/soundstage'

export const dynamic = 'force-dynamic'

/** GET /api/soundstage?roughCutId=... — list cue sheets for a rough cut. */
export async function GET(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const url = new URL(req.url)
  const roughCutId = url.searchParams.get('roughCutId')
  if (!roughCutId) {
    return NextResponse.json({ error: 'roughCutId is required' }, { status: 400 })
  }
  const rows = await db.soundCue.findMany({
    where: { roughCutId },
    orderBy: { createdAt: 'desc' },
    take: 10,
  })
  const items = rows.map((r) => {
    let cues: CueSheet | null = null
    try {
      cues = JSON.parse(r.cuesJson) as CueSheet
    } catch {
      /* ignore */
    }
    return {
      id: r.id,
      roughCutId: r.roughCutId,
      bedAssetId: r.bedAssetId,
      cues: cues?.cues ?? [],
      description: cues?.description ?? '',
      createdAt: r.createdAt.toISOString(),
    }
  })
  return NextResponse.json({ soundCues: items })
}

/** POST /api/soundstage — run the sound stage pipeline on a rough cut. */
export async function POST(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  try {
    const body = (await req.json().catch(() => ({}))) as { roughCutId?: string }
    if (!body.roughCutId) {
      return NextResponse.json({ error: 'roughCutId is required' }, { status: 400 })
    }
    const result = await runSoundstage(body.roughCutId)
    return NextResponse.json({ soundstage: result })
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Sound stage failed' },
      { status: 500 },
    )
  }
}
