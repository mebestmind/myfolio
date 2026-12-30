# 주식투자 관리 앱 — Cloudflare Tunnel 외부 접속 및 배포 가이드

> 작성일: 2026-12-29  
> 대상 폴더: `/Users/kim/work/70_생활앱/주식투자`  
> 고정 접속 주소: **https://stock.bespecial.ai.kr**

---

## 1. 아키텍처 및 선택 배경

이 프로젝트는 정적 프론트엔드 앱이 아니라 **풀스택(프론트 + 백엔드 + 로컬 DB)** 구조입니다.

- **프론트엔드 (`frontend/`)**: Next.js 15 (`http://127.0.0.1:3005`)
  - `frontend/next.config.ts`에서 `/api/:path*` 요청을 `http://127.0.0.1:8000/api/:path*`로 프록시합니다.
- **백엔드 (`backend/`)**: Python FastAPI + Uvicorn (`http://127.0.0.1:8000`)
  - `yfinance`, `google-genai` 사용
  - 개인 주식 포트폴리오 데이터를 로컬 SQLite(`backend/data/portfolio.db`)에 저장합니다.

### 왜 Cloudflare Tunnel 방식을 선택했는가?
- GitHub Pages / Cloudflare Pages는 정적 프론트엔드 전용이라 Python 백엔드와 SQLite DB를 실행할 수 없습니다.
- **맥북 실행 + Cloudflare Tunnel** 구성을 사용하면:
  - 비용 **$0 (무료)**
  - `portfolio.db`가 외부 서버로 나가지 않고 **내 맥북에만 안전하게 보관**
  - 보유 도메인(`bespecial.ai.kr`)으로 **고정 HTTPS 주소(`https://stock.bespecial.ai.kr`)** 사용 가능
  - *(단, 맥북이 켜져 있고 스크립트가 실행 중일 때만 외부/폰에서 접속 가능)*

---

## 2. 구축 완료 내역

### ① 로컬 도구 설치
- **cloudflared**: Homebrew로 설치 완료 (`/opt/homebrew/bin/cloudflared`)

### ② Cloudflare Tunnel & DNS 연결
- **계정**: `mebestmind@gmail.com`
- **터널 이름**: `stock-manager`
- **트래픽 라우팅 (Ingress)**:
  - `https://stock.bespecial.ai.kr` → `http://127.0.0.1:3005` (Next.js 프론트엔드) → `/api/*` → `http://127.0.0.1:8000` (FastAPI 백엔드)
- **DNS 레코드**: `bespecial.ai.kr` 존에 `stock` CNAME 레코드(Proxied, HTTPS 자동 적용) 등록 완료

### ③ 프로젝트 폴더에 추가된 파일
| 파일 | 설명 |
| --- | --- |
| `start-tunnel.sh` | 백엔드(8000) + 프론트엔드(3005) + Cloudflare Tunnel을 한 번에 실행하는 스크립트 (`chmod +x`) |
| `.env.tunnel` | Cloudflare Tunnel 실행 토큰(`CLOUDFLARE_TUNNEL_TOKEN`) 저장 파일 (`chmod 600`, Git 제외) |
| `.gitignore` | `backend/.venv/`, `frontend/node_modules/`, `frontend/.next/`, `.env*`, `backend/data/*.db` 등이 Git에 올라가지 않도록 차단 |

> **보안 주의**: `.env.tunnel`, `backend/.env`, `backend/data/portfolio.db` 파일은 절대 외부에 공유하거나 Git 저장소에 커밋하지 마세요.

---

## 3. 일상 사용 방법

### 실행
맥북 터미널에서 아래 명령을 실행합니다.

```bash
/Users/kim/work/70_생활앱/주식투자/start-tunnel.sh
```

또는 폴더 안에서:

```bash
cd /Users/kim/work/70_생활앱/주식투자
./start-tunnel.sh
```

### 폰 / 외부 브라우저에서 접속
- 주소: **https://stock.bespecial.ai.kr**
- HTTPS로 연결되므로 모바일 브라우저에서 홈 화면에 추가해 앱처럼 사용할 수 있습니다.

### 종료
- 실행 중인 터미널에서 **`Ctrl + C`**를 누르면 백엔드, 프론트엔드, Cloudflare Tunnel 3개 프로세스가 함께 깔끔하게 종료됩니다.

---

## 4. 개인 보안 잠금 (Cloudflare Access) 설정 방법

외부에서 본인만 접속할 수 있도록 이메일 인증코드(OTP) 잠금을 거는 절차입니다. (무료 플랜 $0)

1. [Cloudflare Zero Trust 대시보드](https://one.dash.cloudflare.com/42bcfa6cc91d18bd4aa0ff687daa6f5f)에 접속해 **Free 플랜($0)**으로 팀 이름을 1회 생성합니다.
2. **Access → Applications → Add an application → Self-hosted** 선택:
   - **Application domain**: `stock.bespecial.ai.kr`
   - **Session Duration**: `1 month` (원하는 기간 선택)
3. **Policy** 추가:
   - **Action**: `Allow`
   - **Include → Emails**: `mebestmind@gmail.com`
4. 저장 후 `https://stock.bespecial.ai.kr`에 접속하면 본인 이메일로 온 6자리 인증코드를 입력해야만 열립니다.

---

## 5. 향후 24시간 클라우드 배포가 필요할 때 참고

맥북을 꺼놔도 24시간 접속해야 할 경우에는 아래 구성으로 전환할 수 있습니다.
- **GitHub 저장소**: 반드시 **Private(비공개)**로 생성 (`.gitignore` 이미 적용됨)
- **백엔드 (`backend/`)**: Railway 또는 Fly.io에 배포 + `backend/data` 경로에 **Persistent Volume(영구 디스크)** 마운트
- **프론트엔드 (`frontend/`)**: Vercel 배포 + `frontend/next.config.ts`의 프록시 대상을 `process.env.BACKEND_URL || "http://127.0.0.1:8000"`으로 변경
