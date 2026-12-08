import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { critiqueToDto, markRetryAsset } from '@/lib/studio/critic'

export const dynamic = 'force-dynamic'

/** GET /api/critique/[id] — fetch a single critique by ID. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  const row = await db.critique.findUnique({ where: { id } })
  if (!row) return NextResponse.json({ error: 'Critique not found' }, { status: 404 })
  return NextResponse.json({ critique: critiqueToDto(row) })
}

/** PATCH /api/critique/[id] — link a retry asset after re-generation. */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  const body = (await req.json().catch(() => ({}))) as { retryAssetId?: string }
  if (!body.retryAssetId) {
    return NextResponse.json({ error: 'retryAssetId is required' }, { status: 400 })
  }
  try {
    await markRetryAsset(id, body.retryAssetId)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to link retry' },
      { status: 500 },
    )
  }
}
