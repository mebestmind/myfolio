#!/usr/bin/env bash
set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
TUNNEL_ENV="$ROOT_DIR/.env.tunnel"

if [ ! -f "$TUNNEL_ENV" ]; then
  echo "오류: $TUNNEL_ENV 파일이 없습니다. CLOUDFLARE_TUNNEL_TOKEN을 설정해 주세요."
  exit 1
fi

set -a
source "$TUNNEL_ENV"
set +a

if [ -z "$CLOUDFLARE_TUNNEL_TOKEN" ]; then
  echo "오류: CLOUDFLARE_TUNNEL_TOKEN 값이 비어 있습니다."
  exit 1
fi

echo "▶ 백엔드 서버 시작 (http://127.0.0.1:8000)..."
(cd "$ROOT_DIR/backend" && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) &
BACK_PID=$!

echo "▶ 프론트엔드 서버 시작 (http://127.0.0.1:3005)..."
(cd "$ROOT_DIR/frontend" && npm run dev) &
FRONT_PID=$!

echo "▶ Cloudflare Tunnel 연결 중 (https://stock.bespecial.ai.kr)..."
cloudflared tunnel --no-autoupdate run --token "$CLOUDFLARE_TUNNEL_TOKEN" &
TUNNEL_PID=$!

trap "kill $BACK_PID $FRONT_PID $TUNNEL_PID 2>/dev/null || true" EXIT

echo ""
echo "✅ 준비 완료! 폰/외부에서 접속 주소: https://stock.bespecial.ai.kr"
echo "   (종료하려면 Ctrl+C를 누르세요)"
echo ""
wait
