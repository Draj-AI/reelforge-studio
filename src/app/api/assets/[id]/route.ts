import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { toAssetDto } from '../route'
import fs from 'fs'
import { safeJoin } from '@/lib/studio/storage'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  const asset = await db.asset.findUnique({ where: { id } })
  if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 })
  return NextResponse.json({ asset: toAssetDto(asset) })
}

/**
 * Soft-delete: moves the asset (and any breakdown that points at it) to the
 * trash. The file on disk is left untouched so the item can be restored.
 *
 * If the asset is ALREADY in the trash, calling DELETE again permanently
 * removes it: the file is unlinked and the DB row + breakdowns are deleted.
 */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  try {
    const asset = await db.asset.findUnique({ where: { id } })
    if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 })

    if (!asset.deletedAt) {
      // First call: soft delete — cascade to breakdowns that use this as source.
      const now = new Date()
      await db.$transaction([
        db.breakdown.updateMany({
          where: { sourceAssetId: id, deletedAt: null },
          data: { deletedAt: now },
        }),
        db.asset.update({ where: { id }, data: { deletedAt: now } }),
      ])
      return NextResponse.json({ ok: true, trashed: 1 })
    }

    // Second call: permanent delete — remove the file from disk.
    try {
      const abs = safeJoin(asset.storagePath)
      await fs.promises.rm(abs, { force: true })
    } catch {
      /* file may already be gone */
    }
    await db.$transaction([
      db.breakdown.deleteMany({ where: { sourceAssetId: id } }),
      db.asset.delete({ where: { id } }),
    ])
    return NextResponse.json({ ok: true, permanents: 1 })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error).message || 'Failed to delete asset' },
      { status: 500 },
    )
  }
}

/** Restore an asset (and any trashed breakdown pointing at it). */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const { id } = await ctx.params
  try {
    const body = await req.json().catch(() => ({}))
    if (body?.action !== 'restore') {
      return NextResponse.json({ error: 'Unknown PATCH action' }, { status: 400 })
    }
    const asset = await db.asset.findUnique({ where: { id } })
    if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 })
    await db.$transaction([
      db.breakdown.updateMany({
        where: { sourceAssetId: id, deletedAt: { not: null } },
        data: { deletedAt: null },
      }),
      db.asset.update({ where: { id }, data: { deletedAt: null } }),
    ])
    return NextResponse.json({ ok: true, restored: 1 })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error).message || 'Failed to restore' },
      { status: 500 },
    )
  }
}
