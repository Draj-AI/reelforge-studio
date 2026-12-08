import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import type { AssetDTO, AssetKind, Provenance } from '@/lib/studio/types'

export const dynamic = 'force-dynamic'

export function toAssetDto(a: {
  id: string
  kind: string
  mimeType: string
  sizeBytes: number
  meta: string | null
  provenance: string | null
  createdAt: Date
  deletedAt: Date | null
}): AssetDTO {
  let meta: Record<string, unknown> | null = null
  let provenance: Provenance | null = null
  try {
    meta = a.meta ? JSON.parse(a.meta) : null
  } catch {
    meta = null
  }
  try {
    provenance = a.provenance ? (JSON.parse(a.provenance) as Provenance) : null
  } catch {
    provenance = null
  }
  return {
    id: a.id,
    kind: a.kind as AssetKind,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    meta,
    provenance,
    createdAt: a.createdAt.toISOString(),
    deletedAt: a.deletedAt ? a.deletedAt.toISOString() : null,
  }
}

export async function GET(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const url = new URL(req.url)
  const kind = url.searchParams.get('kind')
  const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get('limit') || '100', 10) || 100))
  const trashed = url.searchParams.get('trashed') === '1'
  const assets = await db.asset.findMany({
    where: {
      ...(kind ? { kind } : {}),
      deletedAt: trashed ? { not: null } : null,
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return NextResponse.json({ assets: assets.map(toAssetDto) })
}
