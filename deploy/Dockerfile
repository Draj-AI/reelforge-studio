# syntax=docker/dockerfile:1
#
# ReelForge Studio — production image.
# Bundles Next.js standalone + ffmpeg + ffprobe + yt-dlp + Prisma (Postgres).
# Runtime: Node 22 on debian bookworm (has apt for ffmpeg).

# ---- build the Next.js standalone bundle ----
FROM oven/bun:1 AS builder
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
# Switch to the Postgres schema for production (Neon).
# MUST come AFTER `COPY . .` — otherwise COPY overwrites the swap with the dev SQLite schema.
RUN cp prisma/schema.prod.prisma prisma/schema.prisma && bunx prisma generate
RUN mkdir -p scripts  # ensure scripts/ exists even if not in source
RUN bun run build
# Safeguard: ensure the Prisma client + query engine land inside the standalone bundle.
RUN mkdir -p .next/standalone/node_modules && \
    cp -r node_modules/.prisma .next/standalone/node_modules/.prisma 2>/dev/null || true && \
    cp -r node_modules/@prisma .next/standalone/node_modules/@prisma 2>/dev/null || true

# ---- runtime: Node + ffmpeg + yt-dlp ----
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg python3 python3-pip ca-certificates tini curl && \
    rm -rf /var/lib/apt/lists/* && \
    pip3 install --break-system-packages --no-cache-dir yt-dlp && \
    npm install -g prisma@6.19.2 tsx

WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/data

# Standalone server (already includes .next/static + public from the build script).
COPY --from=builder /app/.next/standalone ./
# Prisma client + engine for the app runtime (the CLI is installed globally above).
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/prisma ./prisma
# Scripts directory (seed scripts, test scripts — run via `npx tsx scripts/...`)
COPY --from=builder /app/scripts ./scripts
COPY deploy/start.sh ./start.sh
RUN chmod +x start.sh

EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["bash","/app/start.sh"]
