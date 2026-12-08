// ReelForge Studio — Visual Critic panel (scorecards for generated clips).
// Drop-in addition: import { CritiquePanel } from '@/components/studio/critique-panel'
// and render <CritiquePanel assets={assets} onNotice={flash} /> as a tab content.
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
import type { AssetDTO } from '@/lib/studio/types'

const API = '/api'

interface Notice {
  kind: 'ok' | 'error'
  text: string
}

interface CritiqueScores {
  cameraVelocity: number
  visualComplexity: number
  focalClarity: number
  hookRetention: number
  temporalCoherence: number
}

interface CritiqueDTO {
  id: string
  assetId: string
  shotIndex: number
  scores: CritiqueScores
  overall: number
  feedback: string | null
  verdict: string
  retryAssetId: string | null
  createdAt: string
}

function isVideoKind(k: AssetDTO['kind']) {
  return k === 'source_video' || k === 'generated_clip' || k === 'rough_cut'
}

export function CritiquePanel({
  assets,
  onNotice,
}: {
  assets: AssetDTO[]
  onNotice: (n: Notice) => void
}) {
  const [critiques, setCritiques] = useState<CritiqueDTO[]>([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`${API}/critique?limit=30`)
      if (r.ok) {
        const data = await r.json()
        setCritiques(data.critiques || [])
      }
    } catch (e) {
      onNotice({ kind: 'error', text: (e as Error).message })
    } finally {
      setLoading(false)
    }
  }, [onNotice])

  useEffect(() => {
    refresh()
  }, [refresh])

  const videoAssets = assets.filter((a) => isVideoKind(a.kind))

  const handleRun = async (assetId: string) => {
    setRunning(assetId)
    try {
      const r = await fetch(`${API}/critique`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId, maxFrames: 12 }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) {
        onNotice({ kind: 'error', text: data.error || 'Critique failed' })
      } else {
        onNotice({
          kind: 'ok',
          text: `Critique done — overall ${data.critique?.overall}/10 (${data.critique?.verdict})`,
        })
        refresh()
      }
    } finally {
      setRunning(null)
    }
  }

  return (
    <div className="space-y-5">
      <Card className="border-zinc-800 bg-zinc-900">
        <CardHeader>
          <CardTitle className="text-base">Visual Critic</CardTitle>
          <CardDescription>
            Score generated clips against viral retention heuristics. Each critique extracts ~12
            frames and scores them on camera motion, visual complexity, focal clarity, hook
            retention, and temporal coherence.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap gap-2">
            <span className="text-xs text-zinc-500">Run on a video asset:</span>
            {videoAssets.length === 0 ? (
              <span className="text-xs text-zinc-600">No video assets yet.</span>
            ) : (
              videoAssets.slice(0, 12).map((a) => (
                <Button
                  key={a.id}
                  size="sm"
                  variant="outline"
                  className="border-zinc-700 text-zinc-200"
                  disabled={running !== null}
                  onClick={() => handleRun(a.id)}
                >
                  {running === a.id ? 'Scoring…' : `Critique ${a.kind}`}
                </Button>
              ))
            )}
          </div>
          <p className="text-[11px] text-zinc-600">
            Cost: ~12 VLM calls per critique (~$0.12). Run from the Assets tab too.
          </p>
        </CardContent>
      </Card>

      <Card className="border-zinc-800 bg-zinc-900">
        <CardHeader>
          <CardTitle className="text-base">Recent Scorecards</CardTitle>
          <CardDescription>Newest first. Each card shows the 5-axis breakdown.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-sm text-zinc-500">Loading…</p>
          ) : critiques.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-500">
              No critiques yet. Run one on a video asset above.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {critiques.map((c) => (
                <Scorecard
                  key={c.id}
                  critique={c}
                  asset={assets.find((a) => a.id === c.assetId) || null}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Scorecard({
  critique,
  asset,
}: {
  critique: CritiqueDTO
  asset: AssetDTO | null
}) {
  const fileUrl = asset ? `${API}/assets/${asset.id}/file` : null
  const verdictTone =
    critique.verdict === 'pass'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : critique.verdict === 'retry'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : 'bg-red-500/15 text-red-300 border-red-500/30'

  const bars: Array<{ label: string; value: number }> = [
    { label: 'Hook retention', value: critique.scores.hookRetention },
    { label: 'Focal clarity', value: critique.scores.focalClarity },
    { label: 'Visual complexity', value: critique.scores.visualComplexity },
    { label: 'Camera velocity', value: critique.scores.cameraVelocity },
    { label: 'Temporal coherence', value: critique.scores.temporalCoherence },
  ]

  return (
    <div className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-950">
      {fileUrl && (
        <div className="aspect-video w-full bg-black">
          <video src={fileUrl} controls className="h-full w-full object-contain" />
        </div>
      )}
      <div className="p-3">
        <div className="flex items-center justify-between">
          <Badge className={`border ${verdictTone}`}>{critique.verdict}</Badge>
          <span className="text-lg font-semibold text-zinc-100">
            {critique.overall.toFixed(1)}
            <span className="text-xs text-zinc-500">/10</span>
          </span>
        </div>
        <div className="mt-3 space-y-1.5">
          {bars.map((b) => (
            <div key={b.label} className="flex items-center gap-2">
              <span className="w-32 text-[11px] text-zinc-400">{b.label}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full ${
                    b.value >= 7 ? 'bg-emerald-500' : b.value >= 4 ? 'bg-amber-500' : 'bg-red-500'
                  }`}
                  style={{ width: `${b.value * 10}%` }}
                />
              </div>
              <span className="w-6 text-right text-[11px] text-zinc-300">{b.value}</span>
            </div>
          ))}
        </div>
        {critique.feedback && (
          <p className="mt-2 rounded bg-zinc-900 p-2 text-[11px] text-zinc-400">
            <span className="text-zinc-500">Feedback: </span>
            {critique.feedback}
          </p>
        )}
        <div className="mt-2 flex items-center justify-between text-[10px] text-zinc-600">
          <span>{new Date(critique.createdAt).toLocaleString()}</span>
          {critique.retryAssetId && (
            <span className="text-amber-400">retry → {critique.retryAssetId.slice(0, 8)}</span>
          )}
        </div>
      </div>
    </div>
  )
}
