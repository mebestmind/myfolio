# MyFolio (마이폴리오) — Product & Technical Specification

> **작성일**: 2026-12-31  
> **참고**: 본 저장소에는 아직 이슈 트래커 및 트리아지 라벨 설정(`/setup-matt-pocock-skills`)이 되어 있지 않아, 로컬 스펙 문서로 먼저 정리했습니다. GitHub Issues 등에 `ready-for-agent` 라벨로 자동 발행하려면 `/setup-matt-pocock-skills`를 1회 실행해 주세요.

---

## Problem Statement

국내 개인 투자자는 미래에셋·메리츠 등 여러 증권사의 일반 직투, 해외주식, ISA, 연금저축, IRP 계좌와 부동산·예금·대출 같은 비금융 자산을 한눈에 통합 관리하기 어렵다. 기존 로컬 브라우저 저장 방식은 PC와 스마트폰 간 데이터가 동기화되지 않고 캐시 삭제 시 유실 위험이 있으며, 거시지표·종가 데이터가 하드코딩되거나 매번 외부 API에 의존해 오프라인·비용 효율성이 떨어진다. 또한 연금 계좌의 위험자산 70% 한도·편입 제한 상품 여부를 수동으로 점검해야 하고, 증권사 잔고 PDF를 올릴 때마다 전체를 유료 AI OCR로 처리하는 것은 비용과 개인정보 측면에서 비효율적이다. 향후 1인 개인용 도구에서 다중 회원 서비스로 확장할 때도 데이터 구조를 갈아엎지 않고 자연스럽게 전환할 수 있어야 한다.

---

## Solution

**MyFolio(마이폴리오)**는 모바일 퍼스트 PWA 기반의 하이브리드 자산·투자관리 웹 애플리케이션이다.

- **정적 사전 빌드 JSON + 경량 서버리스 API 하이브리드**: 읽기 비중이 높은 거시 브리핑과 종목별 종가 캐시는 배치 파이프라인이 정적 JSON으로 사전 생성해 CDN에서 즉시 서빙하고, 실시간 시세·개인화 저장·인증·OCR 폴백만 서버리스 API로 처리한다.
- **클라우드 DB 동기화 & 단계적 인증 전환**: `localStorage`를 빠른 로컬 캐시로 두고 서버 DB(Cloudflare D1 / 로컬 SQLite)를 원본 저장소로 삼는다. 초기에는 1인용 동기화 키로 PC↔스마트폰을 즉시 동기화하고, 추후 카카오·Google 소셜 로그인 및 이메일 허용 명단(Allowlist)을 켜면 동일한 DB 스키마 위에서 사용자별 격리 저장으로 자동 전환된다.
- **연금 규칙 점검 & 하이브리드 PDF/OCR**: 연금 계좌의 규정 위반·주의·안내 항목을 순수 규칙 엔진으로 자동 진단하며, 연금·증권 PDF는 브라우저 내 로컬 텍스트 파싱을 우선 수행하고 스캔본 페이지만 이미지로 변환해 AI OCR로 폴백한다.
- **설치형 PWA 경험**: 홈 화면 추가, 오프라인 셸 캐시, 무페이로드 웹 푸시, 앱 배지 동기화, 새 배포 감지 알림과 보안 헤더를 기본 제공한다.

---

## User Stories

### 자산 통합 · 포트폴리오 분석
1. As an individual investor, I want to register multiple brokerage accounts categorized by type (direct domestic, overseas, ISA, pension savings, IRP) and owner (self, spouse, child), so that I can see my entire household portfolio in one place.
2. As an investor, I want to view my net worth (gross assets minus debt) alongside securities, pension, real estate, cash, and gold allocations, so that I understand my true financial position.
3. As an investor holding the same ticker across multiple accounts, I want to see merged holding weights with an expandable per-account breakdown, so that I do not underestimate concentration risk.
4. As an investor, I want to filter portfolio analysis by a specific account or view all accounts combined, so that I can inspect both account-level and total allocations.
5. As an investor, I want to inspect my portfolio by market (KR vs US), asset type (stock vs ETF), and sector, so that I can rebalance diversified exposures.
6. As an investor, I want to see estimated annual, monthly, and after-tax monthly dividend cash flow based on my holdings, so that I can track passive income progress.
7. As an investor, I want to project my future financial assets to my target retirement age using annual savings and expected return assumptions, so that I can evaluate long-term compounding.
8. As an investor with underwater positions, I want to run a water-down (average-down) calculator by additional shares, additional amount, or target average price, so that I can plan disciplined entries instead of emotional averaging.

### 전략 포트폴리오 · 투자노트 · 시장 대시보드
9. As an investor, I want to maintain target strategy portfolios (e.g., long-term growth and monthly dividend) with target weights, entry prices, and investment theses, so that I can compare target plans against live prices.
10. As an investor, I want a monthly dividend payout simulator for my dividend strategy portfolio given a hypothetical investment amount, so that I can forecast month-by-month cash flow.
11. As an investor, I want to record categorized investment notes (weekly reviews, memos, research) with tags and source URLs, so that I can keep my investment principles alongside my portfolio.
12. As an investor, I want to view live major market indices (S&P 500, NASDAQ, Dow, SOX, KOSPI, KOSDAQ, USD/KRW, VIX) with manual and periodic refresh, so that I can monitor market conditions without leaving the app.
13. As an investor, I want to view a daily macro briefing (Fed rates, Treasury yields, and liquidity/rate/earnings status axes) loaded from pre-built static feeds, so that the market tab loads instantly without hitting a database.
14. As an investor using the app when live quote APIs are unavailable or slow, I want the app to fall back to pre-built per-ticker static close price caches before hardcoded defaults, so that valuations stay accurate and resilient.

### 연금 규칙 점검 · 하이브리드 PDF/OCR 등록
15. As a pension/IRP holder, I want my retirement accounts automatically checked against regulatory rules (prohibited leveraged/inverse ETFs, individual stocks in IRP/DC, and the 70% risk-asset ceiling), so that I avoid compliance violations before placing orders.
16. As a pension/IRP holder, I want warnings when my risk-asset ratio approaches 65%–70%, when idle cash exceeds a threshold, or when an ETF cannot be automatically classified, so that I can review edge cases proactively.
17. As a pension holder, I want age-based guidance (years remaining until age 55 withdrawal and annual tax-deduction caps), so that I maximize tax benefits.
18. As an investor updating holdings from brokerage screenshots, I want to upload a PNG/JPG balance capture and have AI OCR extract tickers, quantities, and average prices for review before applying to an account, so that manual typing is minimized.
19. As a pension holder with a PDF statement, I want the browser to parse selectable PDF text locally first at zero AI cost and without sending personal data off-device, so that routine imports are fast and private.
20. As a pension holder with a scanned or image-only PDF statement, I want only the unparseable pages converted to images and sent to AI OCR as a fallback, with clear progress and page-count statistics, so that mixed PDFs still succeed reliably.
21. As a pension holder importing a summary PDF containing truncated labels (such as "and N more items"), I want the parser to warn me explicitly rather than guessing hidden tickers, so that inaccurate holdings are never silently added.

### 클라우드 DB 동기화 · 백업 · 충돌 방지
22. As a solo user accessing MyFolio on both PC and smartphone, I want my accounts, holdings, strategies, notes, and settings automatically synced to a cloud database using a shared Sync Key, so that both devices stay identical without requiring full OAuth setup first.
23. As a user editing holdings on two devices, I want optimistic concurrency conflict detection when a newer version exists on the server, with explicit choices to pull the latest server copy or force-overwrite with my current screen, so that I never silently lose edits.
24. As a user testing or resetting my account data, I want a two-step confirmation reset that automatically copies my existing server record into a backup table before clearing active data, so that accidental resets are always recoverable.
25. As a user in an offline or local-only environment, I want all edits saved immediately to local storage and synced automatically when connectivity returns, so that the app remains usable anywhere.

### 소셜 로그인 · 허용 명단 · 한국 모바일 환경 대응
26. As a service operator transitioning from solo use to members, I want Kakao and Google OAuth 2.0 login endpoints backed by signed `HttpOnly` session cookies, so that authenticated users automatically get isolated cloud storage namespaces without migrating the database schema.
27. As a service operator running a private or paid membership, I want an optional email allowlist and admin email list configured via environment variables, so that I can restrict access to approved members or open registration freely by toggling configuration.
28. As a member opening the app inside a Korean in-app browser (KakaoTalk, Naver, Instagram, Line), I want Google login automatically disabled with a clear explanation and a KakaoTalk external-browser deep link button, so that I am not trapped by Google's WebView OAuth block.
29. As a member redirected through an OAuth login flow from a deep link (`#hash`), I want my destination hash preserved across the redirect and restored after login, so that I land on the exact screen I intended.

### PWA · 푸시 · 보안 · 자동 갱신
30. As a mobile user, I want to install MyFolio to my home screen as a standalone PWA with proper icons and theme color, so that it feels like a native app without app store friction.
31. As a PWA user, I want payload-free web push notifications that increment the app icon badge via the Service Worker and clear/sync automatically when I return to the foreground, so that sensitive financial content is never exposed in push payloads.
32. As a PWA user, I want a non-intrusive banner notifying me when a newer build or daily feed version is deployed, so that I can refresh to the latest data and code on demand.
33. As a security-conscious operator, I want strict HTTP security headers (HSTS preload, `frame-ancestors 'self'`, `X-Frame-Options`, `nosniff`, `noindex`) and client-side frame-busting active on all pages, so that clickjacking and search-engine indexing are prevented.
34. As an operator, I want a scheduled daily batch job (weekday pre-market and post-close) that refreshes static market briefs, per-ticker close caches, and build metadata automatically, so that daily data updates require zero manual intervention.

---

## Implementation Decisions

### 1. 하이브리드 아키텍처 및 데이터 계층
- **정적 사전 빌드 데이터 계층**: 거시 브리핑(`brief.json`), 종목별 분할 종가 캐시(`close/<TICKER>.json` + `index.json`), 배포 버전 메타(`build.json`)를 배치 스크립트가 정적 파일로 생성해 CDN에서 직접 서빙한다.
- **시세 조회 우선순위**: 실시간 배치 시세 API(`/api/quote`, 국내는 네이버 증권·해외/지수는 Yahoo Finance, 30초 캐시) → 미수신 종목은 정적 분할 종가 캐시 병렬 조회 → 최종 오프라인 기본 폴백 순으로 동작한다.
- **거시 브리핑 우선순위**: 정적 `brief.json` 우선 로드 → 오프라인/미존재 시 사용자 저장소 내 `macro` 필드 → 기본값 순으로 폴백한다.

### 2. 사용자 저장소 스키마 및 동기화 계약 (`/api/user-store`)
- **공통 SQLite 스키마** (Cloudflare D1과 로컬 FastAPI SQLite가 동일한 테이블 구조 공유):
  - `user_stores`: `(user_id PK, version INT, payload_json TEXT, updated_at TEXT, created_at TEXT)`
  - `user_store_backups`: `(id PK, user_id, version, reason, payload_json, backed_up_at)`
- **API 계약**:
  - `GET /api/user-store`: `{ exists, user_id, version, updated_at, payload, backup_count }` 반환
  - `PUT /api/user-store`: `{ payload, base_version?, force? }` 수신. `base_version` 불일치 && `!force`일 때 `409 Conflict`와 최신 서버 스냅샷(`server_version`, `server_updated_at`, `server_payload`) 반환
  - `DELETE /api/user-store`: 기존 행이 존재하면 `user_store_backups`에 `reason = "reset"`으로 선행 백업 후 본 테이블에서 삭제
- **클라이언트 동기화 정책**: 로컬 변경 시 `localStorage`에 즉시 반영(Optimistic UI) 후 500ms 디바운스로 백그라운드 `PUT` 전송. 서버에서 `GET`으로 내려받아 반영할 때는 재전송 루프를 막기 위해 로컬 전용 저장 경로를 사용한다. 로컬 개발 환경에서는 동일 오리진 404 시 로컬 FastAPI 백엔드로 자동 폴백한다.

### 3. 단계적 인증 전환 및 `user_id` 결정 규칙
- **단일 `resolveUserId` 추상화** (우선순위 순):
  1. 서명된 세션 쿠키(`mf_session`, `HMAC-SHA256`, `HttpOnly; SameSite=Lax`, 14일 만료)의 검증된 이메일 → `user:<email>`
  2. 플랫폼 인증 게이트 헤더(예: Cloudflare Access 이메일) → `user:<email>`
  3. 1인 모드 강제 토큰 환경변수 설정 시 `X-Sync-Key` 일치 검증 → `owner:primary` (불일치 시 `401`)
  4. 사용자 지정 `X-Sync-Key`(4자 이상) → `sync:<SHA-256 앞 24자>`
  5. 로컬 개발 환경 무키 요청 → `owner:local`
- **소셜 로그인 엔드포인트**: `GET /api/auth/me`, `GET /api/auth/login/:provider` (`kakao`, `google`, CSRF `state` 쿠키 발급), `GET /api/auth/callback/:provider` (토큰 교환 → 이메일 조회 → 선택적 `ALLOWED_EMAILS` 검증 → 세션 쿠키 발급), `GET|POST /api/auth/logout`.
- **키 관리 원칙**: 모든 OAuth 비밀키·세션 시크릿·AI 키는 `.env` 또는 배포 플랫폼 Secrets로만 주입하고 저장소에는 빈 키 템플릿만 유지한다.

### 4. 연금 규칙 점검 및 하이브리드 PDF/OCR 모듈
- **연금 규칙 점검 엔진**: 네트워크/스토리지 부수효과가 없는 순수 함수로 설계. 계좌 유형(`IRP`/`DC` vs `연금저축`)과 보유 종목 분류(`prohibited`, `safe`, `risk`, `unknown`)에 따라 `red`/`yellow`/`info` 결과와 계좌별 위험자산 비율을 반환한다.
- **하이브리드 PDF 파서**: 최대 10MB·10페이지 제한. 브라우저 내 PDF.js 워커를 로컬 정적 자산으로 로드해 텍스트 레이어를 Y좌표 행 단위로 재구성해 1차 추출한다. `'외 N건'` 축약 표기는 종목을 추측하지 않고 경고 배열에 기록한다. 로컬 추출 결과가 없는 페이지만 `<canvas>` JPEG로 변환해 기존 AI OCR API로 폴백한다.

### 5. PWA · 보안 헤더 · 배치 자동화
- **Service Worker**: 내비게이션은 네트워크 우선·오프라인 캐시 폴백, `/api/*`·`/build.json`·`/sw.js`는 캐시 제외, 무페이로드 `push` 수신 시 기본 알림 표시 및 `Cache Storage` 배지 카운트 증가 + Badging API 갱신. 포그라운드 복귀 시 배지 초기화 및 `/build.json` 버전 비교 수행.
- **보안 헤더**: 정적 호스팅 헤더 설정으로 HSTS preload, `CSP: frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Robots-Tag: noindex` 일괄 적용 + 클라이언트 프레임 버스팅 병행.
- **일간 배치**: 평일 장전(08:30 KST)·장후(16:00 KST) 및 수동 트리거로 정적 피드와 `build.json`을 갱신한다.

---

## Testing Decisions

### 좋은 테스트의 기준
- 내부 구현 세부사항(프라이빗 헬퍼, React 내부 상태 변수명, SQL 문자열 등)이 아니라 **외부에서 관찰 가능한 동작과 계약(입력→출력, HTTP 상태 코드·JSON 응답, 쿠키·권한 경계, 사용자 시나리오)**만 검증한다.

### 제안 테스트 심(Seams) — 가장 높은 경계 우선
1. **HTTP API 경계 (`/api/user-store`, `/api/auth/*`, `/api/quote`)**
   - `GET` → `PUT`(v1) → `PUT`(v2) → 구버전 `base_version` `PUT` 시 `409 Conflict` → `force: true` 덮어쓰기 → `DELETE` 후 `user_store_backups` 카운트 증가 검증
   - `resolveUserId` 격리: 서로 다른 `X-Sync-Key` 및 서명 세션 쿠키 간 데이터 격리, 위변조 쿠키 거부, `ALLOWED_EMAILS` 미등록 이메일 거부 검증
2. **순수 도메인 엔진 경계 (연금 규칙 점검 & PDF 텍스트 추출)**
   - 연금 규칙 점검: IRP 위험자산 70% 초과(`red`), 65~70% 근접(`yellow`), 개별주/레버리지 편입(`red`), 현금 비중 초과(`yellow`), 정상 통과(`red=0, yellow=0`), 연령별 `info` 출력 검증
   - PDF 텍스트 파서: 정상 국내/미국 종목 줄 추출, `'외 N건'` 축약 표기 시 종목 미생성 및 경고 반환, 텍스트 없는 스캔 페이지에서 AI 폴백 콜백 호출 횟수 검증
3. **정적 빌드 & 프론트엔드 타입 경계**
   - TypeScript 무오류(`tsc --noEmit`) 및 정적 Export 산출물에 PWA 매니페스트·Service Worker·보안 헤더·정적 JSON 피드 포함 여부 검증

### 기존 테스트 현황 (Prior Art)
- 현재 저장소에는 자동화된 프론트엔드/백엔드 테스트 러너가 아직 구성되어 있지 않으며, 지금까지는 `tsc --noEmit`, Next.js 정적 빌드, 라이브 `/api/user-store`·`/api/auth/me` HTTP E2E 호출로 수동 검증했다. 향후 테스트 도입 시 백엔드는 `pytest` + FastAPI `TestClient`, 프론트엔드 순수 엔진은 `vitest`를 최상위 심에 붙이는 것을 권장한다.

---

## Out of Scope

- 실거래 증권사 API(한국투자증권·미래에셋·메리츠 OpenAPI) 직접 주문·자동 잔고 조회 연동
- 유료 결제(토스페이먼츠·포트원·Polar·Stripe) 및 구독 과금·환불 처리
- 1:1 투자자문 채팅함(`/api/advice`) 및 관리자 고객 조회 화면
- 웹 푸시 서버 측 VAPID 키 발송 인프라 및 알림 예약 스케줄러
- 프로덕션 OAuth 콘솔 앱 생성 및 실제 비밀키 등록(운영자 수동 영역)

---

## Further Notes

- 원격 Cloudflare D1(`myfolio-db`, APAC 리전)은 이미 생성 및 초기 스키마·시드 적재가 완료되어 있으며, Cloudflare Pages 배포 시 프로젝트 바인딩에 변수명 `DB`로 연결하면 프로덕션 동기화가 즉시 활성화된다.
- 본 스펙은 기존 [개발 구현 기획서](./개발_구현_기획서.md)의 클린룸 아키텍처 중 `myfolio`에 실제 반영된 범위를 제품·기술 스펙 표준 형식으로 재정리한 문서이다.
