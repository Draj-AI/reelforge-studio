import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import { safeJoin } from '@/lib/studio/storage'
import fs from 'fs'

export const dynamic = 'force-dynamic'

/** GET → counts of trashed assets + breakdowns. */
export async function GET(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const [assets, breakdowns] = await Promise.all([
    db.asset.count({ where: { deletedAt: { not: null } } }),
    db.breakdown.count({ where: { deletedAt: { not: null } } }),
  ])
  const totalBytes = await db.asset
    .aggregate({
      where: { deletedAt: { not: null } },
      _sum: { sizeBytes: true },
    })
    .then((r) => r._sum.sizeBytes || 0)
  return NextResponse.json({ assets, breakdowns, totalBytes })
}

/**
 * DELETE → permanently empty the trash.
 *  - Unlinks every trashed asset's file from disk.
 *  - Deletes trashed breakdown rows.
 *  - Deletes trashed asset rows.
 *  - Returns counts of what was removed.
 *
 * Pass `?kind=asset` or `?kind=breakdown` to scope the purge.
 */
export async function DELETE(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const url = new URL(req.url)
  const scope = url.searchParams.get('kind') // 'asset' | 'breakdown' | undefined (both)

  let purgedAssets = 0
  let purgedBreakdowns = 0
  let freedBytes = 0

  try {
    if (scope === 'asset' || !scope) {
      const trashed = await db.asset.findMany({
        where: { deletedAt: { not: null } },
        select: { id: true, storagePath: true, sizeBytes: true },
      })
      for (const a of trashed) {
        try {
          const abs = safeJoin(a.storagePath)
          await fs.promises.rm(abs, { force: true })
        } catch {
          /* file may already be gone */
        }
        freedBytes += a.sizeBytes
      }
      // Cascade-delete breakdowns whose source asset is being purged.
      await db.breakdown.deleteMany({
        where: { sourceAssetId: { in: trashed.map((a) => a.id) } },
      })
      const r1 = await db.asset.deleteMany({ where: { deletedAt: { not: null } } })
      purgedAssets = r1.count
    }

    if (scope === 'breakdown' || !scope) {
      // Breakdowns whose source asset is NOT itself trashed — otherwise the
      // asset block above already deleted them via cascade.
      const orphanBreakdowns = await db.breakdown.findMany({
        where: { deletedAt: { not: null }, sourceAsset: { deletedAt: null } },
        select: { id: true },
      })
      const r2 = await db.breakdown.deleteMany({
        where: { id: { in: orphanBreakdowns.map((b) => b.id) } },
      })
      purgedBreakdowns = r2.count
    }

    return NextResponse.json({
      ok: true,
      purgedAssets,
      purgedBreakdowns,
      freedBytes,
    })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error).message || 'Failed to empty trash' },
      { status: 500 },
    )
  }
}
