"""
현재 화면의 기본 포트폴리오(계좌·종목·기타자산·전략·노트·거시지표)를
1) 로컬 SQLite DB (/api/user-store -> owner:local)에 적재하고
2) Cloudflare D1용 초기 시드 SQL (functions/migrations/0002_seed_initial_store.sql)을 생성합니다.
"""

import json
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

INITIAL_PAYLOAD = {
    "nextId": 100,
    "settings": {
        "user_name": "투자자",
        "current_age": 45,
        "target_age": 55,
        "annual_saving_krw": 18000000,
        "expected_return_pct": 6.0,
    },
    "accounts": [
        {"id": 1, "name": "메리츠 직투", "broker": "메리츠증권", "category": "직투", "owner": "본인", "cash_krw": 3500000, "cash_usd": 0, "memo": "Super365 국내주식"},
        {"id": 2, "name": "메리츠 해외주식", "broker": "메리츠증권", "category": "해외주식", "owner": "본인", "cash_krw": 0, "cash_usd": 1200, "memo": "Super365 미국주식"},
        {"id": 3, "name": "미래에셋 연금저축", "broker": "미래에셋증권", "category": "연금저축", "owner": "본인", "cash_krw": 2400000, "cash_usd": 0, "memo": "세액공제·배당 ETF"},
        {"id": 4, "name": "미래에셋 ISA", "broker": "미래에셋증권", "category": "ISA", "owner": "본인", "cash_krw": 1100000, "cash_usd": 0, "memo": "중개형 ISA"},
        {"id": 5, "name": "미래에셋 IRP", "broker": "미래에셋증권", "category": "IRP", "owner": "본인", "cash_krw": 1800000, "cash_usd": 0, "memo": "퇴직연금"},
    ],
    "holdings": [
        {"id": 1, "account_id": 1, "ticker": "005930.KS", "name": "삼성전자", "market": "KR", "asset_type": "STOCK", "sector": "반도체", "quantity": 250, "avg_price": 74500, "currency": "KRW", "dividend_yield": 2.1, "dividend_months": "4,5,8,11", "memo": "장기 보유"},
        {"id": 2, "account_id": 1, "ticker": "000660.KS", "name": "SK하이닉스", "market": "KR", "asset_type": "STOCK", "sector": "반도체", "quantity": 60, "avg_price": 198000, "currency": "KRW", "dividend_yield": 0.8, "dividend_months": "4,5,8,11", "memo": "HBM 핵심"},
        {"id": 3, "account_id": 1, "ticker": "009150.KS", "name": "삼성전기", "market": "KR", "asset_type": "STOCK", "sector": "IT부품", "quantity": 45, "avg_price": 148000, "currency": "KRW", "dividend_yield": 1.1, "dividend_months": "4", "memo": "AI 서버 MLCC"},
        {"id": 4, "account_id": 2, "ticker": "NVDA", "name": "엔비디아", "market": "US", "asset_type": "STOCK", "sector": "AI/반도체", "quantity": 85, "avg_price": 134.5, "currency": "USD", "dividend_yield": 0.03, "dividend_months": "3,6,9,12", "memo": "AI GPU 1위"},
        {"id": 5, "account_id": 2, "ticker": "SCHD", "name": "Schwab US Dividend", "market": "US", "asset_type": "ETF", "sector": "배당ETF", "quantity": 180, "avg_price": 27.8, "currency": "USD", "dividend_yield": 3.5, "dividend_months": "3,6,9,12", "memo": "미국 배당성장"},
        {"id": 6, "account_id": 2, "ticker": "AGNC", "name": "AGNC Investment", "market": "US", "asset_type": "STOCK", "sector": "리츠/배당", "quantity": 450, "avg_price": 9.8, "currency": "USD", "dividend_yield": 14.5, "dividend_months": "1,2,3,4,5,6,7,8,9,10,11,12", "memo": "월배당 리츠"},
        {"id": 7, "account_id": 3, "ticker": "360750.KS", "name": "TIGER 미국S&P500", "market": "KR", "asset_type": "ETF", "sector": "미국지수", "quantity": 1400, "avg_price": 19200, "currency": "KRW", "dividend_yield": 1.2, "dividend_months": "1,4,7,10", "memo": "연금 코어"},
        {"id": 8, "account_id": 3, "ticker": "133690.KS", "name": "TIGER 미국나스닥100", "market": "KR", "asset_type": "ETF", "sector": "미국지수", "quantity": 220, "avg_price": 118000, "currency": "KRW", "dividend_yield": 0.6, "dividend_months": "1,4,7,10", "memo": "나스닥 성장"},
        {"id": 9, "account_id": 3, "ticker": "441680.KS", "name": "TIGER 미국배당다우존스", "market": "KR", "asset_type": "ETF", "sector": "배당ETF", "quantity": 1600, "avg_price": 11900, "currency": "KRW", "dividend_yield": 3.6, "dividend_months": "1,2,3,4,5,6,7,8,9,10,11,12", "memo": "월배당"},
        {"id": 10, "account_id": 4, "ticker": "472150.KS", "name": "TIGER 배당커버드콜액티브", "market": "KR", "asset_type": "ETF", "sector": "배당ETF", "quantity": 1100, "avg_price": 12800, "currency": "KRW", "dividend_yield": 9.8, "dividend_months": "1,2,3,4,5,6,7,8,9,10,11,12", "memo": "ISA 비과세 배당"},
        {"id": 11, "account_id": 4, "ticker": "069500.KS", "name": "KODEX 200", "market": "KR", "asset_type": "ETF", "sector": "국내지수", "quantity": 300, "avg_price": 34500, "currency": "KRW", "dividend_yield": 2.0, "dividend_months": "1,4,7,10", "memo": "국내 지수"},
        {"id": 12, "account_id": 5, "ticker": "360750.KS", "name": "TIGER 미국S&P500", "market": "KR", "asset_type": "ETF", "sector": "미국지수", "quantity": 650, "avg_price": 19500, "currency": "KRW", "dividend_yield": 1.2, "dividend_months": "1,4,7,10", "memo": "IRP 위험자산"},
        {"id": 13, "account_id": 5, "ticker": "488770.KS", "name": "KODEX 머니마켓액티브", "market": "KR", "asset_type": "ETF", "sector": "채권/MMF", "quantity": 90, "avg_price": 101200, "currency": "KRW", "dividend_yield": 3.1, "dividend_months": "1,2,3,4,5,6,7,8,9,10,11,12", "memo": "IRP 안전자산"},
    ],
    "other_assets": [
        {"id": 1, "category": "REAL_ESTATE", "name": "사는 집", "amount_krw": 70000000, "subtitle": "자가 / 보증금 기준 (수정 가능)"},
        {"id": 2, "category": "CASH", "name": "비상금 예금", "amount_krw": 15000000, "subtitle": "파킹통장·예금"},
        {"id": 3, "category": "LOAN", "name": "신용/주담대 대출", "amount_krw": 35000000, "subtitle": "갚을 것"},
    ],
    "strategy_portfolios": [
        {"id": 1, "name": "장기성장", "kind": "GROWTH", "description": "AI 밸류체인·미국지수 중심 목표 비중 관리", "risk_profile": "공격형", "benchmark_ticker": "^KS11"},
        {"id": 2, "name": "현금배당", "kind": "DIVIDEND", "description": "매달 현금흐름이 들어오는 월배당 포트폴리오", "risk_profile": "월 현금흐름", "benchmark_ticker": "^KS11"},
    ],
    "strategy_targets": [
        {"id": 1, "portfolio_id": 1, "group_name": "AI 반도체", "ticker": "NVDA", "name": "엔비디아", "market": "US", "target_weight": 25, "entry_price": 130, "dividend_yield": 0.03, "dividend_months": "3,6,9,12", "thesis": "AI GPU 1위, 데이터센터 핵심"},
        {"id": 2, "portfolio_id": 1, "group_name": "국내 메모리", "ticker": "000660.KS", "name": "SK하이닉스", "market": "KR", "target_weight": 20, "entry_price": 185000, "dividend_yield": 0.8, "dividend_months": "4,5,8,11", "thesis": "HBM 글로벌 1위"},
        {"id": 3, "portfolio_id": 1, "group_name": "국내 메모리", "ticker": "005930.KS", "name": "삼성전자", "market": "KR", "target_weight": 15, "entry_price": 65000, "dividend_yield": 2.1, "dividend_months": "4,5,8,11", "thesis": "메모리·파운드리 밸류에이션 매력"},
        {"id": 4, "portfolio_id": 1, "group_name": "미국 지수", "ticker": "360750.KS", "name": "TIGER 미국S&P500", "market": "KR", "target_weight": 25, "entry_price": 19000, "dividend_yield": 1.2, "dividend_months": "1,4,7,10", "thesis": "장기 우상향 코어"},
        {"id": 5, "portfolio_id": 1, "group_name": "미국 지수", "ticker": "133690.KS", "name": "TIGER 미국나스닥100", "market": "KR", "target_weight": 15, "entry_price": 115000, "dividend_yield": 0.6, "dividend_months": "1,4,7,10", "thesis": "빅테크 성장 집중"},
        {"id": 6, "portfolio_id": 2, "group_name": "월배당 리츠", "ticker": "AGNC", "name": "AGNC Investment", "market": "US", "target_weight": 33.4, "entry_price": 9.8, "dividend_yield": 14.5, "dividend_months": "1,2,3,4,5,6,7,8,9,10,11,12", "thesis": "미국 월배당 모기지 리츠"},
        {"id": 7, "portfolio_id": 2, "group_name": "국내 월배당 ETF", "ticker": "472150.KS", "name": "TIGER 배당커버드콜액티브", "market": "KR", "target_weight": 33.3, "entry_price": 12800, "dividend_yield": 9.8, "dividend_months": "1,2,3,4,5,6,7,8,9,10,11,12", "thesis": "ISA 절세 계좌 고배당 월배당"},
        {"id": 8, "portfolio_id": 2, "group_name": "미국 배당 ETF", "ticker": "441680.KS", "name": "TIGER 미국배당다우존스", "market": "KR", "target_weight": 33.3, "entry_price": 11900, "dividend_yield": 3.6, "dividend_months": "1,2,3,4,5,6,7,8,9,10,11,12", "thesis": "연금저축 안정적 배당성장"},
    ],
    "insight_notes": [
        {
            "id": 1,
            "category": "위클리",
            "title": "내 포트폴리오 점검 원칙 (물렸을 때 대응 기준)",
            "content": "1) 손실 종목을 감정적으로 추가매수하지 않고, 비중 상한선(종목당 20%)을 먼저 확인한다.\n2) 배당주/지수 ETF로 현금흐름을 만들며 버틸 체력을 확보한다.\n3) 미래에셋 연금·ISA 계좌는 매월 적립식 리밸런싱 유지.",
            "source": "내 투자 원칙",
            "source_url": "",
            "tags": "원칙,리밸런싱,멘탈관리",
        },
        {
            "id": 2,
            "category": "메모",
            "title": "미래에셋·메리츠 계좌 잔고 업데이트 & 백업 방법",
            "content": "내 자산 > 자산 수정에서 종목을 추가하거나 '데이터 백업'으로 JSON 파일을 저장하면 PC와 스마트폰 간에도 데이터를 옮길 수 있습니다.",
            "source": "사용 가이드",
            "source_url": "",
            "tags": "미래에셋,메리츠,백업",
        },
    ],
    "macro": {
        "updated_at": "실시간 시세 + 거시지표 요약",
        "fomc": {
            "target_range": "4.25 - 4.50%",
            "effective_rate": "4.33%",
            "us2y": "4.28%",
            "us10y": "4.52%",
            "next_meeting": "다음 FOMC 일정",
        },
        "axes": [
            {"name": "유동성", "subtitle": "연준자산 · 금융여건", "status": "우호", "sigma": -0.05, "favorable": 3, "unfavorable": 2},
            {"name": "금리", "subtitle": "미국채 10년 · 스프레드", "status": "중립", "sigma": -0.22, "favorable": 2, "unfavorable": 2},
            {"name": "이익", "subtitle": "기업이익 · 성장 · 고용", "status": "우호", "sigma": 0.04, "favorable": 3, "unfavorable": 1},
        ],
    },
}


def main() -> None:
    req = urllib.request.Request(
        "http://127.0.0.1:8000/api/user-store",
        data=json.dumps({"payload": INITIAL_PAYLOAD, "force": True}, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="PUT",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    print("LOCAL_SEED_OK:", res)

    with urllib.request.urlopen("http://127.0.0.1:8000/api/user-store", timeout=10) as resp:
        got = json.loads(resp.read().decode("utf-8"))
    p = got["payload"]
    print(
        f"LOCAL_VERIFY_OK: exists={got['exists']} v={got['version']} "
        f"accounts={len(p['accounts'])} holdings={len(p['holdings'])} "
        f"others={len(p['other_assets'])} strategies={len(p['strategy_portfolios'])} "
        f"targets={len(p['strategy_targets'])} notes={len(p['insight_notes'])} macro_axes={len(p['macro']['axes'])}"
    )

    now = datetime.now(timezone.utc).isoformat()
    payload_sql = json.dumps(INITIAL_PAYLOAD, ensure_ascii=False).replace("'", "''")
    sql = (
        "-- Cloudflare D1 초기 시드: 현재 화면의 기본 계좌·종목·전략·노트·거시지표 일괄 적재\n"
        "-- 적용: npx wrangler d1 execute <DB_NAME> --remote --file=functions/migrations/0002_seed_initial_store.sql\n\n"
        "INSERT OR IGNORE INTO user_stores (user_id, version, payload_json, updated_at, created_at)\n"
        f"VALUES ('owner:primary', 1, '{payload_sql}', '{now}', '{now}');\n"
    )
    root = Path(__file__).resolve().parents[2]
    out = root / "functions" / "migrations" / "0002_seed_initial_store.sql"
    out.write_text(sql, encoding="utf-8")
    print("D1_SEED_SQL_OK:", out, out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
