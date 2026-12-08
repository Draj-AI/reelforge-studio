import { NextRequest, NextResponse } from 'next/server'
import { isAuthed } from '@/lib/studio/auth'
import { retrieveRelevantNews, indexAllNews, buildRagContext, ragStats } from '@/lib/studio/rag'

export const dynamic = 'force-dynamic'

/** GET /api/rag?query=...&k=5 — retrieve relevant news for a query. */
export async function GET(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const url = new URL(req.url)
  const query = url.searchParams.get('query')
  const k = Math.min(20, Math.max(1, parseInt(url.searchParams.get('k') || '5', 10) || 5))

  if (query) {
    const items = await retrieveRelevantNews(query, k)
    const context = await buildRagContext(query, k)
    const stats = await ragStats()
    return NextResponse.json({ results: items, context, stats })
  }

  // No query — just return stats.
  const stats = await ragStats()
  return NextResponse.json({ stats })
}

/** POST /api/rag — trigger indexing of all un-embedded news items. */
export async function POST(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  try {
    const count = await indexAllNews()
    const stats = await ragStats()
    return NextResponse.json({ indexed: count, stats })
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Indexing failed' },
      { status: 500 },
    )
  }
}
