import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { runCritique, critiqueToDto } from '@/lib/studio/critic'

export const dynamic = 'force-dynamic'

/** GET /api/critique — list recent critiques, optionally filtered by assetId. */
export async function GET(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const url = new URL(req.url)
  const assetId = url.searchParams.get('assetId')
  const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get('limit') || '20', 10) || 20))

  const rows = await db.critique.findMany({
    where: assetId ? { assetId } : undefined,
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return NextResponse.json({ critiques: rows.map(critiqueToDto) })
}

/** POST /api/critique — run a new critique pass on an asset. */
export async function POST(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  try {
    const body = (await req.json().catch(() => ({}))) as {
      assetId?: string
      shotIndex?: number
      maxFrames?: number
    }
    if (!body.assetId) {
      return NextResponse.json({ error: 'assetId is required' }, { status: 400 })
    }

    const result = await runCritique({
      assetId: body.assetId,
      shotIndex: body.shotIndex ?? 0,
      maxFrames: body.maxFrames ?? 12,
    })

    return NextResponse.json({ critique: result })
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Critique failed' },
      { status: 500 },
    )
  }
}
