import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { STUDIO_VERSION, costCapUsd, getCapabilities } from '@/lib/studio/config'
import { listEngineStatuses } from '@/lib/studio/engines'
import { isAuthed, authRequired } from '@/lib/studio/auth'
import { storageUsageBytes } from '@/lib/studio/storage'
import { hydrateSecretsIntoEnv } from '@/lib/studio/secrets'
import type { StatusDTO } from '@/lib/studio/types'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest) {
  await hydrateSecretsIntoEnv()
  // 401 when the passcode gate is on — the client then shows the login screen
  // instead of rendering a broken dashboard with "Passcode required" everywhere.
  if (!isAuthed(_req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  const caps = getCapabilities()
  // DB stats are best-effort: a missing/failed DB must not break the status
  // endpoint (or the login flow) — report zeros instead of crashing.
  let jobs = 0
  let assets = 0
  let clips = 0
  let roughCuts = 0
  let breakdowns = 0
  let spendUsd = 0
  let storageBytes = 0
  try {
    const [j, a, c, r, b, spend, storage] = await Promise.all([
      db.job.count(),
      db.asset.count({ where: { deletedAt: null } }),
      db.asset.count({ where: { kind: 'generated_clip', deletedAt: null } }),
      db.asset.count({ where: { kind: 'rough_cut', deletedAt: null } }),
      db.breakdown.count({ where: { deletedAt: null } }),
      db.job.aggregate({ _sum: { costUsd: true } }),
      storageUsageBytes(),
    ])
    jobs = j
    assets = a
    clips = c
    roughCuts = r
    breakdowns = b
    spendUsd = Math.round((spend._sum.costUsd || 0) * 10000) / 10000
    storageBytes = storage
  } catch {
    /* DB not ready — zeros are fine; the login gate still works. */
  }
  const body: StatusDTO = {
    version: STUDIO_VERSION,
    capabilities: {
      ffmpeg: caps.ffmpeg,
      ffprobe: caps.ffprobe,
      ytDlp: caps.ytDlp,
      llm: true,
      vision: true,
      image: true,
      tts: true,
      asr: true,
    },
    engines: listEngineStatuses(),
    costCapUsd: costCapUsd(),
    authRequired: authRequired(),
    counts: {
      jobs,
      assets,
      clips,
      breakdowns,
      roughCuts,
      spendUsd,
      storageBytes,
    },
  }
  return NextResponse.json(body)
}
