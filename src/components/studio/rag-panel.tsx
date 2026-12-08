// ReelForge Studio — RAG Knowledge Injection panel (sub-component of NewsroomPanel).
// Drop-in addition: import { RagPanel } from '@/components/studio/rag-panel'
// and render <RagPanel onNotice={flash} /> inside the NewsroomPanel return.
'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'

const API = '/api'

interface Notice {
  kind: 'ok' | 'error'
  text: string
}

interface RagStats {
  totalNews: number
  embedded: number
  provider: string
}

interface RagResult {
  id: string
  title: string
  summary: string | null
  source: string
  similarity: number
}

export function RagPanel({ onNotice }: { onNotice: (n: Notice) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<RagResult[]>([])
  const [context, setContext] = useState('')
  const [stats, setStats] = useState<RagStats | null>(null)
  const [searching, setSearching] = useState(false)
  const [indexing, setIndexing] = useState(false)

  const refreshStats = useCallback(async () => {
    try {
      const r = await fetch(`${API}/rag`)
      if (r.ok) {
        const data = await r.json()
        setStats(data.stats || null)
      }
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    refreshStats()
  }, [refreshStats])

  const search = async () => {
    if (!query.trim()) return
    setSearching(true)
    try {
      const r = await fetch(`${API}/rag?query=${encodeURIComponent(query)}&k=5`)
      if (r.ok) {
        const data = await r.json()
        setResults(data.results || [])
        setContext(data.context || '')
        if (data.stats) setStats(data.stats)
      } else {
        onNotice({ kind: 'error', text: 'RAG search failed' })
      }
    } finally {
      setSearching(false)
    }
  }

  const indexAll = async () => {
    setIndexing(true)
    try {
      const r = await fetch(`${API}/rag`, { method: 'POST' })
      if (r.ok) {
        const data = await r.json()
        onNotice({
          kind: 'ok',
          text: `Indexed ${data.indexed} news items via ${data.stats?.provider || 'hash'}`,
        })
        if (data.stats) setStats(data.stats)
      } else {
        onNotice({ kind: 'error', text: 'RAG indexing failed' })
      }
    } finally {
      setIndexing(false)
    }
  }

  return (
    <Card className="border-zinc-800 bg-zinc-900">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base">RAG Knowledge Injection</CardTitle>
          <CardDescription>
            Retrieve hyper-specific SF/Bay news headlines that match your viral template,
            then inject them into the generation prompt as regional hooks.
          </CardDescription>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="border-zinc-700 text-zinc-200"
          disabled={indexing}
          onClick={indexAll}
        >
          {indexing ? 'Indexing…' : 'Index all news'}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {stats && (
          <div className="flex flex-wrap gap-3 text-xs text-zinc-400">
            <Badge variant="outline" className="border-zinc-700 text-zinc-300">
              {stats.embedded}/{stats.totalNews} embedded
            </Badge>
            <Badge variant="outline" className="border-zinc-700 text-zinc-300">
              {stats.provider}
            </Badge>
          </div>
        )}
        <div className="flex gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && search()}
            placeholder='Try: "housing crisis" or "tech layoffs" or "BART delay"'
            className="border-zinc-700 bg-zinc-950 text-zinc-100"
          />
          <Button
            onClick={search}
            disabled={searching || !query.trim()}
            className="bg-gradient-to-r from-cyan-500 to-sky-500 text-white"
          >
            {searching ? 'Searching…' : 'Retrieve'}
          </Button>
        </div>
        {results.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-zinc-400">Top matches:</div>
            {results.map((r) => (
              <div
                key={r.id}
                className="flex items-start justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-zinc-200">{r.title}</div>
                  <div className="text-[11px] text-zinc-500">
                    [{r.source}] · sim {r.similarity.toFixed(3)}
                  </div>
                </div>
              </div>
            ))}
            {context && (
              <div className="mt-2 rounded-md border border-cyan-800/40 bg-cyan-950/20 p-3">
                <div className="text-[11px] font-medium text-cyan-300">
                  Prompt injection block (auto-added to spoof generation):
                </div>
                <pre className="mt-1 whitespace-pre-wrap text-[11px] text-cyan-200/80">
                  {context}
                </pre>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
