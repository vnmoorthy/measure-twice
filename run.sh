#!/usr/bin/env bash
# One command: build the UI (if needed) and serve everything on http://localhost:8000
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Copy .env.example to .env and add your keys"; exit 1; }
if [ ! -d frontend/dist ] || [ "${REBUILD:-0}" = "1" ]; then
  (cd frontend && pnpm install --silent && pnpm build)
fi
cd backend
uv sync -q
exec uv run uvicorn app.api:app --host 0.0.0.0 --port "${PORT:-8000}"
