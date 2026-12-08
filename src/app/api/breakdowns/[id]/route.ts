import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { safeJoin } from '@/lib/studio/storage'
import type { BreakdownDTO, Shot } from '@/lib/studio/types'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  const b = await db.breakdown.findUnique({ where: { id } })
  if (!b) return NextResponse.json({ error: 'Breakdown not found' }, { status: 404 })

  let shots: Shot[] = []
  try {
    shots = JSON.parse(b.shots)
  } catch {
    /* ignore */
  }

  const sourceAsset = await db.asset.findUnique({ where: { id: b.sourceAssetId } })
  let sourceMeta: Record<string, unknown> | null = null
  if (sourceAsset?.meta) {
    try {
      sourceMeta = JSON.parse(sourceAsset.meta)
    } catch {
      sourceMeta = null
    }
  }

  const dto: BreakdownDTO & {
    sourceAsset: { id: string; mimeType: string } | null
    sourceMeta: Record<string, unknown> | null
    deletedAt: string | null
  } = {
    id: b.id,
    sourceAssetId: b.sourceAssetId,
    title: b.title,
    videoMd: b.videoMd,
    shots,
    createdAt: b.createdAt.toISOString(),
    sourceAsset: sourceAsset ? { id: sourceAsset.id, mimeType: sourceAsset.mimeType } : null,
    sourceMeta,
    deletedAt: b.deletedAt ? b.deletedAt.toISOString() : null,
  }
  void safeJoin
  return NextResponse.json(dto)
}

/** Soft-delete: move to trash. The source asset is NOT touched. */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  const now = new Date()
  try {
    const b = await db.breakdown.findUnique({ where: { id } })
    if (!b) return NextResponse.json({ error: 'Breakdown not found' }, { status: 404 })
    if (b.deletedAt) {
      // Already in trash — caller probably wants a permanent delete here.
      await db.breakdown.delete({ where: { id } })
      return NextResponse.json({ ok: true, permanents: 1 })
    }
    await db.breakdown.update({ where: { id }, data: { deletedAt: now } })
    return NextResponse.json({ ok: true, trashed: 1 })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error).message || 'Failed to delete' },
      { status: 500 },
    )
  }
}

/** Restore from trash (clear deletedAt). Body: { action: 'restore' } */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  try {
    const body = await req.json().catch(() => ({}))
    if (body?.action === 'restore') {
      const b = await db.breakdown.findUnique({ where: { id } })
      if (!b) return NextResponse.json({ error: 'Breakdown not found' }, { status: 404 })
      // Only restore if the source asset is itself not in trash.
      const asset = b.sourceAssetId
        ? await db.asset.findUnique({ where: { id: b.sourceAssetId } })
        : null
      if (asset?.deletedAt) {
        // Restore the asset too so the breakdown isn't orphaned in active view.
        await db.asset.update({ where: { id: asset.id }, data: { deletedAt: null } })
      }
      await db.breakdown.update({ where: { id }, data: { deletedAt: null } })
      return NextResponse.json({ ok: true, restored: 1 })
    }
    return NextResponse.json({ error: 'Unknown PATCH action' }, { status: 400 })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error).message || 'Failed to restore' },
      { status: 500 },
    )
  }
}
