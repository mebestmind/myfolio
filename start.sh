#!/usr/bin/env bash
set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "▶ 백엔드 서버 시작 (http://127.0.0.1:8000)..."
(cd "$ROOT_DIR/backend" && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) &
BACK_PID=$!

echo "▶ 프론트엔드 서버 시작 (http://localhost:3005)..."
(cd "$ROOT_DIR/frontend" && npm run dev) &
FRONT_PID=$!

trap "kill $BACK_PID $FRONT_PID 2>/dev/null || true" EXIT
wait
