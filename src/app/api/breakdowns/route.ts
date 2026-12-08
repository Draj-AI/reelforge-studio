import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'
import type { Shot } from '@/lib/studio/types'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const url = new URL(req.url)
  const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get('limit') || '20', 10) || 20))
  const trashed = url.searchParams.get('trashed') === '1'
  const rows = await db.breakdown.findMany({
    where: trashed ? { deletedAt: { not: null } } : { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  const items = rows.map((b) => {
    let shots: Shot[] = []
    try {
      shots = JSON.parse(b.shots)
    } catch {
      /* ignore */
    }
    return {
      id: b.id,
      sourceAssetId: b.sourceAssetId,
      title: b.title,
      shotCount: shots.length,
      createdAt: b.createdAt.toISOString(),
      deletedAt: b.deletedAt ? b.deletedAt.toISOString() : null,
    }
  })
  return NextResponse.json({ breakdowns: items })
}
