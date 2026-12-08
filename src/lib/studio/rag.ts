// ReelForge Studio — RAG knowledge injection pipeline.
//
// Embeds scraped NewsItems into a vector store and retrieves the most
// semantically similar stories for a given viral template / story prompt.
// Retrieved headlines are injected into the generation prompt as
// "hyper-specific regional hooks" to maximize audience resonance.
//
// Embedding provider (hybrid):
//   1. OpenAI text-embedding-3-small when OPENAI_API_KEY is set (1536 dims, semantic)
//   2. Hash-based bag-of-words fallback (256 dims, lexical) — always available
//
// Storage: NewsEmbedding table (embedding as JSON array). Cosine similarity
// is computed in JS — fast enough for a few thousand news items.
import { db } from '@/lib/db'

// ── Config ──────────────────────────────────────────────────────────────────

const HASH_DIMS = 256
const OPENAI_MODEL = 'text-embedding-3-small'

function openAiKey(): string {
  return (process.env.OPENAI_API_KEY || '').trim()
}

function activeModelVersion(): string {
  return openAiKey() ? `openai-${OPENAI_MODEL}` : `hash-${HASH_DIMS}`
}

// ── Hash-based fallback embedder ────────────────────────────────────────────

/**
 * Bag-of-words hash embedder. Tokenizes text into lowercase words, hashes
 * each into one of HASH_DIMS buckets, and L2-normalizes the result.
 * Not semantic but captures keyword overlap well — good enough for
 * news headlines which are keyword-dense.
 */
function hashEmbed(text: string, dims = HASH_DIMS): number[] {
  const vec = new Array(dims).fill(0)
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2)
  for (const word of words) {
    let h = 0
    for (let i = 0; i < word.length; i++) {
      h = ((h << 5) - h + word.charCodeAt(i)) | 0
    }
    const idx = Math.abs(h) % dims
    vec[idx] += 1
  }
  // L2 normalize so cosine similarity is just a dot product.
  const mag = Math.sqrt(vec.reduce((s, v) => s + v * v, 0))
  if (mag > 0) {
    for (let i = 0; i < dims; i++) vec[i] /= mag
  }
  return vec
}

// ── OpenAI embedder ─────────────────────────────────────────────────────────

async function openAiEmbed(text: string): Promise<number[]> {
  const key = openAiKey()
  if (!key) throw new Error('OPENAI_API_KEY not set')
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      input: text.slice(0, 8000),
    }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`OpenAI embeddings ${res.status}: ${body.slice(0, 200)}`)
  }
  const data = (await res.json()) as {
    data?: Array<{ embedding?: number[] }>
  }
  const emb = data.data?.[0]?.embedding
  if (!emb || !Array.isArray(emb)) throw new Error('OpenAI returned no embedding')
  return emb
}

// ── Public embed API ────────────────────────────────────────────────────────

/**
 * Embed text using the active provider. Returns { vector, modelVersion }.
 * Falls back to hash embedding if OpenAI fails.
 */
export async function embedText(text: string): Promise<{ vector: number[]; modelVersion: string }> {
  const mv = activeModelVersion()
  if (mv.startsWith('openai-')) {
    try {
      const vec = await openAiEmbed(text)
      return { vector: vec, modelVersion: mv }
    } catch (err) {
      console.error('[rag.embedText] OpenAI failed, falling back to hash:', err instanceof Error ? err.message : err)
    }
  }
  return { vector: hashEmbed(text), modelVersion: `hash-${HASH_DIMS}` }
}

// ── Similarity ──────────────────────────────────────────────────────────────

/** Cosine similarity for two equal-length vectors. Assumes L2-normalized. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}

// ── Indexing ────────────────────────────────────────────────────────────────

/**
 * Embed a NewsItem's title + summary and store in the NewsEmbedding table.
 * If an embedding already exists for this news item AND the model version
 * matches, skip. If the model version changed (e.g. user added OPENAI_API_KEY),
 * re-embed.
 */
export async function indexNewsItem(newsItemId: string): Promise<void> {
  const item = await db.newsItem.findUnique({ where: { id: newsItemId } })
  if (!item) return

  // Check if we already have a current embedding.
  const existing = await db.newsEmbedding.findUnique({ where: { newsItemId } })
  const mv = activeModelVersion()
  if (existing && existing.modelVersion === mv) return // up to date

  const text = `${item.title}. ${item.summary || ''}`.trim()
  const { vector } = await embedText(text)

  if (existing) {
    await db.newsEmbedding.update({
      where: { newsItemId },
      data: { embedding: JSON.stringify(vector), modelVersion: mv },
    })
  } else {
    await db.newsEmbedding.create({
      data: {
        newsItemId,
        embedding: JSON.stringify(vector),
        modelVersion: mv,
      },
    })
  }
}

/**
 * Index all news items that don't have an embedding yet (or have a stale one).
 * Returns the count of items indexed.
 */
export async function indexAllNews(): Promise<number> {
  const mv = activeModelVersion()
  // Find all news item IDs that already have a current embedding.
  const existingEmbeddings = await db.newsEmbedding.findMany({
    where: { modelVersion: mv },
    select: { newsItemId: true },
  })
  const existingIds = new Set(existingEmbeddings.map((e) => e.newsItemId))

  // Find news items that don't have a current embedding.
  const items = await db.newsItem.findMany({
    take: 200, // batch limit
    select: { id: true },
    orderBy: { createdAt: 'desc' },
  })
  const toIndex = items.filter((i) => !existingIds.has(i.id))

  let count = 0
  for (const item of toIndex) {
    try {
      await indexNewsItem(item.id)
      count++
    } catch (err) {
      console.error('[rag.indexAllNews] failed for', item.id, err)
    }
  }
  return count
}

// ── Retrieval ───────────────────────────────────────────────────────────────

export interface RetrievedNews {
  id: string
  title: string
  summary: string | null
  url: string
  source: string
  category: string
  publishedAt: string | null
  similarity: number
}

/**
 * Retrieve the top-K most similar news items for a query.
 * Embeds the query, loads all embeddings from the DB, and ranks by cosine
 * similarity. For a few hundred items this is <10ms.
 */
export async function retrieveRelevantNews(
  query: string,
  k = 5,
): Promise<RetrievedNews[]> {
  const mv = activeModelVersion()
  const { vector: queryVec } = await embedText(query)

  // Load all embeddings with the same model version.
  const rows = await db.newsEmbedding.findMany({
    where: { modelVersion: mv },
    select: { newsItemId: true, embedding: true },
  })

  if (rows.length === 0) return []

  // Score every item.
  const scored: Array<{ newsItemId: string; sim: number }> = []
  for (const row of rows) {
    try {
      const vec = JSON.parse(row.embedding) as number[]
      const sim = cosineSimilarity(queryVec, vec)
      scored.push({ newsItemId: row.newsItemId, sim })
    } catch {
      /* skip corrupted embeddings */
    }
  }

  // Sort by similarity desc, take top K*2 (we'll filter after joining).
  scored.sort((a, b) => b.sim - a.sim)
  const topIds = scored.slice(0, k * 2)

  // Join with news items.
  const newsItems = await db.newsItem.findMany({
    where: { id: { in: topIds.map((s) => s.newsItemId) } },
  })

  const byId = new Map(newsItems.map((n) => [n.id, n]))
  const results: RetrievedNews[] = []
  for (const s of topIds) {
    const n = byId.get(s.newsItemId)
    if (!n) continue
    results.push({
      id: n.id,
      title: n.title,
      summary: n.summary,
      url: n.url,
      source: n.source,
      category: n.category,
      publishedAt: n.publishedAt ? n.publishedAt.toISOString() : null,
      similarity: Math.round(s.sim * 1000) / 1000,
    })
    if (results.length >= k) break
  }
  return results
}

/**
 * Build a RAG context string for prompt injection.
 * Returns a formatted block of hyper-specific regional headlines that match
 * the query (the viral template's theme).
 */
export async function buildRagContext(query: string, k = 5): Promise<string> {
  const items = await retrieveRelevantNews(query, k)
  if (items.length === 0) return ''
  const lines = items.map(
    (n) => `- [${n.source}] ${n.title}${n.summary ? ` — ${n.summary.slice(0, 120)}` : ''}`,
  )
  return `HYPER-SPECIFIC REGIONAL HOOKS (real SF/Bay Area news, retrieved via RAG):
${lines.join('\n')}

Weave 1-2 of these headlines into the narrative as concrete local references.`
}

// ── Stats ───────────────────────────────────────────────────────────────────

export async function ragStats(): Promise<{
  totalNews: number
  embedded: number
  modelVersion: string
  provider: string
}> {
  const mv = activeModelVersion()
  const [totalNews, embedded] = await Promise.all([
    db.newsItem.count(),
    db.newsEmbedding.count({ where: { modelVersion: mv } }),
  ])
  return {
    totalNews,
    embedded,
    modelVersion: mv,
    provider: mv.startsWith('openai-') ? 'OpenAI text-embedding-3-small' : 'Hash (lexical fallback)',
  }
}
