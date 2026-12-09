#!/bin/sh
set -e
echo "[start] ReelForge Studio on 0.0.0.0:3000 (DATA_DIR=${DATA_DIR:-/data})"
mkdir -p ${DATA_DIR:-/data}/sources ${DATA_DIR:-/data}/keyframes ${DATA_DIR:-/data}/stills ${DATA_DIR:-/data}/clips ${DATA_DIR:-/data}/audio ${DATA_DIR:-/data}/roughcuts ${DATA_DIR:-/data}/tmp

# The Z.ai SDK reads a .z-ai-config JSON file (NOT env vars). Build it at startup
# from the ZAI_API_KEY / ZAI_BASE_URL secrets set in the environment.
if [ -n "$ZAI_API_KEY" ] && [ -n "$ZAI_BASE_URL" ]; then
  printf '{"baseUrl":"%s","apiKey":"%s"}\n' "$ZAI_BASE_URL" "$ZAI_API_KEY" > /app/.z-ai-config
  chmod 600 /app/.z-ai-config
  echo "[start] .z-ai-config created"
else
  echo "[start] WARN: ZAI_API_KEY / ZAI_BASE_URL not set — LLM/TTS/image/vision engines will fail."
fi

# Apply the Postgres schema on Neon (idempotent). No --accept-data-loss:
# a destructive change warns instead of dropping data, and errors stay visible.
if [ -n "$DATABASE_URL" ]; then
  npx prisma db push --schema=prisma/schema.prisma --skip-generate || echo "[start] WARN: prisma db push failed — check DATABASE_URL."
fi

exec node server.js
