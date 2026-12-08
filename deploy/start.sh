#!/usr/bin/env bash
# ReelForge Studio — container entrypoint.
set -e
cd /app

export HOSTNAME="${HOSTNAME:-0.0.0.0}"
export PORT="${PORT:-3000}"

# The Z.ai SDK reads a .z-ai-config JSON file (NOT env vars). Build it at startup
# from the ZAI_API_KEY / ZAI_BASE_URL secrets you set on the host.
if [ -n "$ZAI_API_KEY" ] && [ -n "$ZAI_BASE_URL" ]; then
  printf '{"baseUrl":"%s","apiKey":"%s"}\n' "$ZAI_BASE_URL" "$ZAI_API_KEY" > /app/.z-ai-config
  chmod 600 /app/.z-ai-config
else
  echo "[start] WARN: ZAI_API_KEY / ZAI_BASE_URL not set — LLM/TTS/image/vision engines will fail."
fi

# Persistent asset storage (mount a volume at /data on Fly.io/Railway).
mkdir -p \
  "$DATA_DIR"/sources "$DATA_DIR"/keyframes "$DATA_DIR"/stills \
  "$DATA_DIR"/clips "$DATA_DIR"/audio "$DATA_DIR"/roughcuts "$DATA_DIR"/tmp

# Apply the Postgres schema on Neon (idempotent — safe on every boot).
if [ -n "$DATABASE_URL" ]; then
  prisma db push \
    --schema=prisma/schema.prisma --skip-generate --accept-data-loss \
    2>/dev/null || echo "[start] WARN: prisma db push failed — check DATABASE_URL / Neon reachability."
fi

echo "[start] ReelForge Studio on $HOSTNAME:$PORT (DATA_DIR=$DATA_DIR)"
exec node server.js
