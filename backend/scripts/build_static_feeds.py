"""
정적 JSON 배치 파이프라인 빌더
- 네이버 증권(국내 종목/코스피/코스닥) + Yahoo Finance(미국 종목/지수/국채금리/환율)에서 최신 시세 수집
- frontend/public/data/brief.json (거시 브리핑)
- frontend/public/data/close/<TICKER>.json (종목별 분할 종가 캐시)
- frontend/public/data/close/index.json (캐시 인덱스)
- frontend/public/build.json (배포·데이터 갱신 버전)
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

from macro_models import build_macro_bundle

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parents[2]
PUBLIC_DIR = ROOT / "frontend" / "public"
DATA_DIR = PUBLIC_DIR / "data"
CLOSE_DIR = DATA_DIR / "close"

NAVER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Referer": "https://m.stock.naver.com/",
}
YAHOO_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
}

DEFAULT_TICKERS = [
    # 주요 지수 & 환율 & 국채
    "^GSPC", "^IXIC", "^DJI", "^SOX", "^KS11", "^KQ11", "KRW=X", "^VIX", "^TNX",
    # 국내 주요/기본 종목 & ETF
    "005930.KS", "000660.KS", "009150.KS", "069500.KS",
    "360750.KS", "133690.KS", "441680.KS", "472150.KS", "488770.KS",
    # 미국 주요/기본 종목 & ETF
    "NVDA", "AAPL", "MSFT", "AMZN", "GOOGL", "TSLA", "SPY", "QQQ", "SCHD", "JEPI", "AGNC",
]


def _parse_num(val: Any, fallback: float = 0.0) -> float:
    if val is None:
        return fallback
    try:
        return float(str(val).replace(",", "").strip())
    except Exception:
        return fallback


def _extract_kr_code(ticker: str) -> Optional[str]:
    t = ticker.strip().upper()
    if t.endswith(".KS") or t.endswith(".KQ"):
        return t[:-3]
    if len(t) == 6 and re.fullmatch(r"[0-9A-Z]{6}", t) and any(c.isdigit() for c in t):
        return t
    return None


def _safe_filename(ticker: str) -> str:
    return re.sub(r"[^A-Za-z0-9._=-]", "_", ticker.strip().upper())


def fetch_naver(client: httpx.Client, ticker: str) -> Optional[Dict[str, Any]]:
    t = ticker.strip().upper()
    if t == "^KS11":
        url = "https://m.stock.naver.com/api/index/KOSPI/basic"
    elif t == "^KQ11":
        url = "https://m.stock.naver.com/api/index/KOSDAQ/basic"
    else:
        code = _extract_kr_code(t)
        if not code:
            return None
        url = f"https://m.stock.naver.com/api/stock/{code}/basic"

    try:
        res = client.get(url, headers=NAVER_HEADERS)
        if res.status_code != 200:
            return None
        data = res.json()
        price = _parse_num(data.get("closePrice"))
        if price <= 0:
            return None
        diff = _parse_num(data.get("compareToPreviousClosePrice"))
        pct = _parse_num(data.get("fluctuationsRatio"))
        cmp_code = str((data.get("compareToPreviousPrice") or {}).get("code", ""))
        if cmp_code in ("4", "5"):
            diff = -abs(diff)
            pct = -abs(pct)
        return {
            "ticker": ticker,
            "price": round(price, 2),
            "prev_close": round(price - diff, 2),
            "change_pct": round(pct, 2),
            "currency": "KRW",
            "live": True,
            "source": "naver",
        }
    except Exception:
        return None


def fetch_yahoo_history_1y(client: httpx.Client, ticker: str) -> List[Dict[str, Any]]:
    try:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?range=1y&interval=1d"
        res = client.get(url, headers=YAHOO_HEADERS)
        if res.status_code != 200:
            return []
        data = res.json()
        result = ((data.get("chart") or {}).get("result") or [None])[0]
        if not result:
            return []
        ts_list = result.get("timestamp") or []
        closes = (((result.get("indicators") or {}).get("quote") or [{}])[0].get("close") or [])
        pts: List[Dict[str, Any]] = []
        for ts, c in zip(ts_list, closes):
            if isinstance(c, (int, float)) and c > 0:
                d_str = datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d")
                pts.append({"d": d_str, "c": round(float(c), 2)})
        return pts
    except Exception:
        return []


def fetch_yahoo(client: httpx.Client, ticker: str) -> Optional[Dict[str, Any]]:
    try:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?range=5d&interval=1d"
        res = client.get(url, headers=YAHOO_HEADERS)
        if res.status_code != 200:
            return None
        data = res.json()
        result = ((data.get("chart") or {}).get("result") or [None])[0]
        if not result:
            return None
        meta = result.get("meta") or {}
        closes = [
            v for v in (((result.get("indicators") or {}).get("quote") or [{}])[0].get("close") or [])
            if isinstance(v, (int, float))
        ]
        price = meta.get("regularMarketPrice") or (closes[-1] if closes else 0)
        prev = (
            meta.get("previousClose")
            or (closes[-2] if len(closes) >= 2 else None)
            or meta.get("chartPreviousClose")
            or price
        )
        if not price or price <= 0:
            return None
        pct = ((price - prev) / prev * 100.0) if prev and prev > 0 else 0.0
        currency = "KRW" if (ticker.endswith(".KS") or ticker.endswith(".KQ") or ticker == "KRW=X") else "USD"
        return {
            "ticker": ticker,
            "price": round(float(price), 2),
            "prev_close": round(float(prev), 2),
            "change_pct": round(float(pct), 2),
            "currency": currency,
            "live": True,
            "source": "yahoo",
        }
    except Exception:
        return None


def build_brief(quotes: Dict[str, Dict[str, Any]], now_kst: datetime) -> Dict[str, Any]:
    vix = quotes.get("^VIX", {}).get("price", 15.8)
    us10y = quotes.get("^TNX", {}).get("price", 4.45)
    sp_chg = quotes.get("^GSPC", {}).get("change_pct", 0.0)
    sox_chg = quotes.get("^SOX", {}).get("change_pct", 0.0)

    liquidity_status = "우호" if vix < 20 else ("중립" if vix < 26 else "경계")
    rate_status = "우호" if us10y < 4.1 else ("중립" if us10y < 4.6 else "경계")
    earnings_status = "우호" if (sp_chg + sox_chg) >= 0 else "중립"

    return {
        "updated_at": f"배치 갱신 · {now_kst.strftime('%Y-%m-%d %H:%M KST')}",
        "generated_at_iso": now_kst.isoformat(),
        "fomc": {
            "target_range": "4.25 - 4.50%",
            "effective_rate": "4.33%",
            "us2y": f"{max(2.5, round(us10y - 0.24, 2)):.2f}%",
            "us10y": f"{us10y:.2f}%",
            "next_meeting": "정기 FOMC 일정 기준",
        },
        "axes": [
            {
                "name": "유동성",
                "subtitle": f"VIX {vix:.2f} · 금융여건",
                "status": liquidity_status,
                "sigma": round((18.0 - vix) / 10.0, 2),
                "favorable": 3 if liquidity_status == "우호" else 2,
                "unfavorable": 1 if liquidity_status == "우호" else 2,
            },
            {
                "name": "금리",
                "subtitle": f"미국채 10년 {us10y:.2f}% · 스프레드",
                "status": rate_status,
                "sigma": round((4.2 - us10y) / 2.0, 2),
                "favorable": 3 if rate_status == "우호" else 2,
                "unfavorable": 1 if rate_status == "우호" else 2,
            },
            {
                "name": "이익",
                "subtitle": f"S&P {sp_chg:+.2f}% · 반도체 {sox_chg:+.2f}%",
                "status": earnings_status,
                "sigma": round((sp_chg + sox_chg) / 5.0, 2),
                "favorable": 3 if earnings_status == "우호" else 2,
                "unfavorable": 1,
            },
        ],
    }


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CLOSE_DIR.mkdir(parents=True, exist_ok=True)

    now_utc = datetime.now(timezone.utc)
    now_kst = now_utc.astimezone(KST)
    quotes: Dict[str, Dict[str, Any]] = {}

    with httpx.Client(timeout=8.0, follow_redirects=True) as client:
        for ticker in DEFAULT_TICKERS:
            q: Optional[Dict[str, Any]] = None
            if ticker in ("^KS11", "^KQ11") or _extract_kr_code(ticker):
                q = fetch_naver(client, ticker)
            if not q:
                q = fetch_yahoo(client, ticker)
            if q:
                q["updated_at"] = now_kst.isoformat()
                hist = fetch_yahoo_history_1y(client, ticker)
                if hist:
                    q["history"] = hist
                    all_c = [p["c"] for p in hist]
                    q["high52w"] = max(all_c)
                    q["low52w"] = min(all_c)
                quotes[ticker] = q
                fname = _safe_filename(ticker) + ".json"
                (CLOSE_DIR / fname).write_text(
                    json.dumps(q, ensure_ascii=False, indent=2), encoding="utf-8"
                )

    # 1. 종목별 종가 캐시 인덱스
    close_index = {
        "updated_at": now_kst.isoformat(),
        "count": len(quotes),
        "tickers": sorted(quotes.keys()),
    }
    (CLOSE_DIR / "index.json").write_text(
        json.dumps(close_index, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # 2. 거시 브리핑 정적 JSON (FRED 공개 CSV + Yahoo 시계열 기반 매크로 맵 포함)
    try:
        brief = build_macro_bundle(quotes, now_kst)
    except Exception as exc:
        print(f"MACRO_BUNDLE_FALLBACK: {exc}")
        brief = build_brief(quotes, now_kst)
    (DATA_DIR / "brief.json").write_text(
        json.dumps(brief, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # 3. build.json 갱신 (PWA 새 버전/데이터 감지용)
    build_meta = {
        "version": now_kst.strftime("%Y.%m.%d.%H%M"),
        "builtAt": now_utc.isoformat(),
        "feedsUpdatedAt": now_kst.isoformat(),
        "cachedTickers": len(quotes),
    }
    (PUBLIC_DIR / "build.json").write_text(
        json.dumps(build_meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(
        f"STATIC_FEEDS_OK: cached={len(quotes)}/{len(DEFAULT_TICKERS)} "
        f"brief={DATA_DIR / 'brief.json'} build_ver={build_meta['version']}"
    )


if __name__ == "__main__":
    main()
