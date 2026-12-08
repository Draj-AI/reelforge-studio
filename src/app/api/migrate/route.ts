// ReelForge Studio — /api/migrate
//
// Runs raw SQL to add new columns + tables that were added in recent updates.
// This bypasses the need for the prisma CLI inside the container — the Next.js
// app uses its existing Prisma Client connection to execute the DDL.
//
// Idempotent: uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS, so it's safe to
// run multiple times.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'

export const dynamic = 'force-dynamic'

const MIGRATIONS: Array<{ name: string; sql: string }> = [
  {
    name: 'Asset.deletedAt',
    sql: `ALTER TABLE "Asset" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP`,
  },
  {
    name: 'Breakdown.deletedAt',
    sql: `ALTER TABLE "Breakdown" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP`,
  },
  {
    name: 'Asset_deletedAt_idx',
    sql: `CREATE INDEX IF NOT EXISTS "Asset_deletedAt_idx" ON "Asset"("deletedAt")`,
  },
  {
    name: 'Breakdown_deletedAt_idx',
    sql: `CREATE INDEX IF NOT EXISTS "Breakdown_deletedAt_idx" ON "Breakdown"("deletedAt")`,
  },
  {
    name: 'CustomPreset',
    sql: `CREATE TABLE IF NOT EXISTS "CustomPreset" (
      "id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "prompt" TEXT NOT NULL,
      "motion" TEXT NOT NULL DEFAULT 'kenburns',
      "category" TEXT NOT NULL DEFAULT 'custom',
      "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "CustomPreset_pkey" PRIMARY KEY ("id")
    )`,
  },
  {
    name: 'StoryTemplate',
    sql: `CREATE TABLE IF NOT EXISTS "StoryTemplate" (
      "id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "prompt" TEXT NOT NULL,
      "category" TEXT NOT NULL DEFAULT 'viral',
      "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "StoryTemplate_pkey" PRIMARY KEY ("id")
    )`,
  },
  {
    name: 'Critique',
    sql: `CREATE TABLE IF NOT EXISTS "Critique" (
      "id" TEXT NOT NULL,
      "assetId" TEXT NOT NULL,
      "shotIndex" INTEGER NOT NULL DEFAULT 0,
      "scoresJson" TEXT NOT NULL,
      "overall" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "feedback" TEXT,
      "verdict" TEXT NOT NULL DEFAULT 'pass',
      "retryAssetId" TEXT,
      "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "Critique_pkey" PRIMARY KEY ("id")
    )`,
  },
  {
    name: 'Critique indexes',
    sql: `CREATE INDEX IF NOT EXISTS "Critique_assetId_createdAt_idx" ON "Critique"("assetId", "createdAt");
          CREATE INDEX IF NOT EXISTS "Critique_verdict_idx" ON "Critique"("verdict");
          CREATE INDEX IF NOT EXISTS "Critique_createdAt_idx" ON "Critique"("createdAt")`,
  },
  {
    name: 'SoundCue',
    sql: `CREATE TABLE IF NOT EXISTS "SoundCue" (
      "id" TEXT NOT NULL,
      "roughCutId" TEXT NOT NULL,
      "cuesJson" TEXT NOT NULL,
      "bedAssetId" TEXT,
      "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "SoundCue_pkey" PRIMARY KEY ("id")
    )`,
  },
  {
    name: 'SoundCue_roughCutId_idx',
    sql: `CREATE INDEX IF NOT EXISTS "SoundCue_roughCutId_idx" ON "SoundCue"("roughCutId")`,
  },
  {
    name: 'NewsEmbedding',
    sql: `CREATE TABLE IF NOT EXISTS "NewsEmbedding" (
      "id" TEXT NOT NULL,
      "newsItemId" TEXT NOT NULL,
      "embedding" TEXT NOT NULL,
      "modelVersion" TEXT NOT NULL DEFAULT 'hash-256',
      "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "NewsEmbedding_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "NewsEmbedding_newsItemId_key" UNIQUE ("newsItemId")
    )`,
  },
]

export async function POST(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }

  const results: Array<{ name: string; ok: boolean; error?: string }> = []
  let allOk = true

  for (const migration of MIGRATIONS) {
    try {
      // Split on semicolons for multi-statement migrations, run each separately.
      const statements = migration.sql.split(';').map((s) => s.trim()).filter(Boolean)
      for (const stmt of statements) {
        await db.$executeRawUnsafe(stmt)
      }
      results.push({ name: migration.name, ok: true })
    } catch (error) {
      const msg = (error as Error).message || String(error)
      // "already exists" errors are not real failures — treat as ok.
      if (msg.includes('already exists') || msg.includes('duplicate column') || msg.includes('exists')) {
        results.push({ name: migration.name, ok: true })
      } else {
        results.push({ name: migration.name, ok: false, error: msg.slice(0, 200) })
        allOk = false
      }
    }
  }

  return NextResponse.json({
    ok: allOk,
    migrations: results,
    summary: `${results.filter((r) => r.ok).length}/${results.length} migrations applied`,
  })
}

/** GET — dry run: list what migrations would run. */
export async function GET(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }
  return NextResponse.json({
    migrations: MIGRATIONS.map((m) => m.name),
    count: MIGRATIONS.length,
  })
}
