import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { mixBedIntoRoughCut } from '@/lib/studio/soundstage'

export const dynamic = 'force-dynamic'

/**
 * POST /api/soundstage/[id]/mix — mix the bed from cue sheet [id] into its
 * rough cut, producing a new rough_cut asset with the soundstage mixed in.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  try {
    const body = (await req.json().catch(() => ({}))) as { bedVolume?: number }
    const cue = await db.soundCue.findUnique({ where: { id } })
    if (!cue) return NextResponse.json({ error: 'Cue sheet not found' }, { status: 404 })
    if (!cue.bedAssetId) {
      return NextResponse.json({ error: 'No bed asset was rendered for this cue sheet' }, { status: 400 })
    }
    const newAssetId = await mixBedIntoRoughCut(
      cue.roughCutId,
      cue.bedAssetId,
      body.bedVolume ?? 0.35,
    )
    return NextResponse.json({ newRoughCutAssetId: newAssetId })
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Mix failed' },
      { status: 500 },
    )
  }
}
