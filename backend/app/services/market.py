import time
from datetime import datetime, timezone
from typing import Dict, List, Optional
import httpx
import yfinance as yf
from ..database import get_conn

# 실시간 캐시 TTL (국내 네이버 실시간 30초, 해외 Yahoo 3분)
_MEM_CACHE: Dict[str, tuple[float, dict]] = {}
KR_CACHE_TTL_SEC = 30
US_CACHE_TTL_SEC = 180

_NAVER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    "Referer": "https://m.stock.naver.com/",
}


def _parse_num(val: object, default: float = 0.0) -> float:
    if val is None:
        return default
    try:
        return float(str(val).replace(",", "").strip())
    except Exception:
        return default


def _extract_kr_code(ticker: str) -> Optional[str]:
    t = ticker.strip().upper()
    if t.endswith(".KS") or t.endswith(".KQ"):
        return t[:-3]
    if len(t) == 6 and t.isalnum() and any(ch.isdigit() for ch in t):
        return t
    return None


def _fetch_naver_quote(ticker: str) -> Optional[dict]:
    """네이버 증권 모바일 API로 국내 주식·ETF·코스피·코스닥 실시간 시세 조회"""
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
        with httpx.Client(timeout=4.0, headers=_NAVER_HEADERS) as client:
            resp = client.get(url)
            if resp.status_code != 200:
                return None
            data = resp.json()
            price = _parse_num(data.get("closePrice"))
            if price <= 0:
                return None
            diff = _parse_num(data.get("compareToPreviousClosePrice"))
            change_pct = _parse_num(data.get("fluctuationsRatio"))
            # 하락 코드(4: 하한, 5: 하락)인데 부호가 양수로 올 경우 방어
            cmp_code = str((data.get("compareToPreviousPrice") or {}).get("code", ""))
            if cmp_code in ("4", "5"):
                if diff > 0:
                    diff = -diff
                if change_pct > 0:
                    change_pct = -change_pct
            prev_close = price - diff
            return {
                "ticker": ticker,
                "price": round(price, 2),
                "prev_close": round(prev_close, 2),
                "change_pct": round(change_pct, 2),
                "currency": "KRW",
                "live": True,
                "source": "naver",
                "market_status": data.get("marketStatus", ""),
                "traded_at": data.get("localTradedAt", ""),
            }
    except Exception:
        return None

# 네트워크 장애 또는 오프라인 시 안전한 기본 시세 (KRW/USD)
FALLBACK_PRICES: Dict[str, dict] = {
    "KRW=X": {"price": 1430.0, "prev_close": 1425.0, "change_pct": 0.35, "currency": "KRW"},
    "^GSPC": {"price": 6050.0, "prev_close": 6010.0, "change_pct": 0.67, "currency": "USD"},
    "^IXIC": {"price": 19850.0, "prev_close": 19720.0, "change_pct": 0.66, "currency": "USD"},
    "^DJI": {"price": 43800.0, "prev_close": 43500.0, "change_pct": 0.69, "currency": "USD"},
    "^SOX": {"price": 5120.0, "prev_close": 5160.0, "change_pct": -0.78, "currency": "USD"},
    "^KS11": {"price": 2480.0, "prev_close": 2465.0, "change_pct": 0.61, "currency": "KRW"},
    "^KQ11": {"price": 695.0, "prev_close": 690.0, "change_pct": 0.72, "currency": "KRW"},
    "^VIX": {"price": 15.8, "prev_close": 16.4, "change_pct": -3.66, "currency": "USD"},
    "005930.KS": {"price": 58500.0, "prev_close": 58000.0, "change_pct": 0.86, "currency": "KRW"},
    "000660.KS": {"price": 178000.0, "prev_close": 175500.0, "change_pct": 1.42, "currency": "KRW"},
    "009150.KS": {"price": 132000.0, "prev_close": 131000.0, "change_pct": 0.76, "currency": "KRW"},
    "NVDA": {"price": 138.5, "prev_close": 136.2, "change_pct": 1.69, "currency": "USD"},
    "SCHD": {"price": 28.4, "prev_close": 28.2, "change_pct": 0.71, "currency": "USD"},
    "AGNC": {"price": 9.65, "prev_close": 9.60, "change_pct": 0.52, "currency": "USD"},
    "360750.KS": {"price": 20850.0, "prev_close": 20680.0, "change_pct": 0.82, "currency": "KRW"},
    "133690.KS": {"price": 129500.0, "prev_close": 128000.0, "change_pct": 1.17, "currency": "KRW"},
    "441680.KS": {"price": 12450.0, "prev_close": 12400.0, "change_pct": 0.40, "currency": "KRW"},
    "472150.KS": {"price": 13150.0, "prev_close": 13080.0, "change_pct": 0.54, "currency": "KRW"},
    "069500.KS": {"price": 33900.0, "prev_close": 33650.0, "change_pct": 0.74, "currency": "KRW"},
    "488770.KS": {"price": 102400.0, "prev_close": 102380.0, "change_pct": 0.02, "currency": "KRW"},
}

# 한국/미국 대표 종목 빠른 검색용 내장 디렉토리
POPULAR_SYMBOLS = [
    {"ticker": "005930.KS", "name": "삼성전자", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "반도체"},
    {"ticker": "000660.KS", "name": "SK하이닉스", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "반도체"},
    {"ticker": "005380.KS", "name": "현대차", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "자동차"},
    {"ticker": "035420.KS", "name": "NAVER", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "IT/플랫폼"},
    {"ticker": "035720.KS", "name": "카카오", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "IT/플랫폼"},
    {"ticker": "009150.KS", "name": "삼성전기", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "IT부품"},
    {"ticker": "373220.KS", "name": "LG에너지솔루션", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "2차전지"},
    {"ticker": "006400.KS", "name": "삼성SDI", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "2차전지"},
    {"ticker": "012450.KS", "name": "한화에어로스페이스", "market": "KR", "asset_type": "STOCK", "currency": "KRW", "sector": "방산"},
    {"ticker": "069500.KS", "name": "KODEX 200", "market": "KR", "asset_type": "ETF", "currency": "KRW", "sector": "국내지수"},
    {"ticker": "360750.KS", "name": "TIGER 미국S&P500", "market": "KR", "asset_type": "ETF", "currency": "KRW", "sector": "미국지수"},
    {"ticker": "133690.KS", "name": "TIGER 미국나스닥100", "market": "KR", "asset_type": "ETF", "currency": "KRW", "sector": "미국지수"},
    {"ticker": "360200.KS", "name": "ACE 미국S&P500", "market": "KR", "asset_type": "ETF", "currency": "KRW", "sector": "미국지수"},
    {"ticker": "441680.KS", "name": "TIGER 미국배당다우존스", "market": "KR", "asset_type": "ETF", "currency": "KRW", "sector": "배당ETF"},
    {"ticker": "472150.KS", "name": "TIGER 배당커버드콜액티브", "market": "KR", "asset_type": "ETF", "currency": "KRW", "sector": "배당ETF"},
    {"ticker": "488770.KS", "name": "KODEX 머니마켓액티브", "market": "KR", "asset_type": "ETF", "currency": "KRW", "sector": "채권/MMF"},
    {"ticker": "NVDA", "name": "엔비디아 (NVIDIA)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "AI/반도체"},
    {"ticker": "AAPL", "name": "애플 (Apple)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "빅테크"},
    {"ticker": "MSFT", "name": "마이크로소프트 (Microsoft)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "빅테크"},
    {"ticker": "AMZN", "name": "아마존 (Amazon)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "빅테크"},
    {"ticker": "GOOGL", "name": "알파벳 (Google)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "빅테크"},
    {"ticker": "TSLA", "name": "테슬라 (Tesla)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "전기차/AI"},
    {"ticker": "META", "name": "메타 (Meta)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "빅테크"},
    {"ticker": "AVGO", "name": "브로드컴 (Broadcom)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "AI/반도체"},
    {"ticker": "PLTR", "name": "팔란티어 (Palantir)", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "AI/SW"},
    {"ticker": "SPY", "name": "SPDR S&P 500 ETF", "market": "US", "asset_type": "ETF", "currency": "USD", "sector": "미국지수"},
    {"ticker": "QQQ", "name": "Invesco QQQ Trust", "market": "US", "asset_type": "ETF", "currency": "USD", "sector": "미국지수"},
    {"ticker": "SCHD", "name": "Schwab US Dividend Equity", "market": "US", "asset_type": "ETF", "currency": "USD", "sector": "배당ETF"},
    {"ticker": "JEPI", "name": "JPMorgan Equity Premium", "market": "US", "asset_type": "ETF", "currency": "USD", "sector": "배당ETF"},
    {"ticker": "AGNC", "name": "AGNC Investment", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "리츠/배당"},
    {"ticker": "O", "name": "Realty Income", "market": "US", "asset_type": "STOCK", "currency": "USD", "sector": "리츠/배당"},
]


def _load_db_cache(ticker: str) -> Optional[dict]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM price_cache WHERE ticker = ?", (ticker,)
        ).fetchone()
        if not row:
            return None
        return dict(row)


def _save_db_cache(ticker: str, data: dict) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO price_cache (ticker, price, prev_close, change_pct, currency, dividend_yield, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(ticker) DO UPDATE SET
                price = excluded.price,
                prev_close = excluded.prev_close,
                change_pct = excluded.change_pct,
                currency = excluded.currency,
                dividend_yield = excluded.dividend_yield,
                updated_at = excluded.updated_at
            """,
            (
                ticker,
                data["price"],
                data["prev_close"],
                data["change_pct"],
                data.get("currency", "KRW"),
                data.get("dividend_yield", 0.0),
                now_iso,
            ),
        )


def get_quote(ticker: str, force_refresh: bool = False) -> dict:
    now = time.time()
    is_kr = ticker.upper() in ("^KS11", "^KQ11") or _extract_kr_code(ticker) is not None
    ttl = KR_CACHE_TTL_SEC if is_kr else US_CACHE_TTL_SEC

    if not force_refresh and ticker in _MEM_CACHE:
        ts, cached = _MEM_CACHE[ticker]
        if now - ts < ttl:
            return cached

    # 1) 국내 주식/ETF/코스피/코스닥 → 네이버 증권 실시간 API 우선
    if is_kr:
        naver_res = _fetch_naver_quote(ticker)
        if naver_res:
            _MEM_CACHE[ticker] = (now, naver_res)
            _save_db_cache(ticker, naver_res)
            return naver_res

    # 2) 미국 주식/ETF/지수/환율 (또는 네이버 실패 시 폴백) → Yahoo Finance
    try:
        t = yf.Ticker(ticker)
        hist = t.history(period="5d")
        if hist is not None and len(hist) >= 1:
            price = float(hist["Close"].iloc[-1])
            prev_close = float(hist["Close"].iloc[-2]) if len(hist) >= 2 else price
            change_pct = ((price - prev_close) / prev_close * 100.0) if prev_close else 0.0
            currency = "KRW" if ticker.endswith(".KS") or ticker.endswith(".KQ") or ticker == "KRW=X" else "USD"
            result = {
                "ticker": ticker,
                "price": round(price, 2),
                "prev_close": round(prev_close, 2),
                "change_pct": round(change_pct, 2),
                "currency": currency,
                "live": True,
                "source": "yahoo",
            }
            _MEM_CACHE[ticker] = (now, result)
            _save_db_cache(ticker, result)
            return result
    except Exception:
        pass

    # Fallback 1: DB cache
    db_cached = _load_db_cache(ticker)
    if db_cached:
        db_cached["live"] = False
        _MEM_CACHE[ticker] = (now, db_cached)
        return db_cached

    # Fallback 2: Built-in default
    fb = FALLBACK_PRICES.get(ticker)
    if fb:
        result = {"ticker": ticker, **fb, "live": False}
        _MEM_CACHE[ticker] = (now, result)
        return result

    return {
        "ticker": ticker,
        "price": 0.0,
        "prev_close": 0.0,
        "change_pct": 0.0,
        "currency": "KRW" if ticker.endswith((".KS", ".KQ")) else "USD",
        "live": False,
    }


def get_quotes_batch(tickers: List[str], force_refresh: bool = False) -> Dict[str, dict]:
    unique = list(dict.fromkeys(tickers))
    return {tk: get_quote(tk, force_refresh=force_refresh) for tk in unique}


def get_usd_krw_rate(force_refresh: bool = False) -> float:
    q = get_quote("KRW=X", force_refresh=force_refresh)
    return q["price"] if q["price"] > 0 else 1430.0


def search_symbols(query: str) -> List[dict]:
    q = query.strip().lower()
    if not q:
        return POPULAR_SYMBOLS[:12]
    matches = [
        item
        for item in POPULAR_SYMBOLS
        if q in item["name"].lower() or q in item["ticker"].lower() or q in item["sector"].lower()
    ]
    return matches[:15]


def get_market_indices(force_refresh: bool = False) -> List[dict]:
    index_specs = [
        ("^GSPC", "S&P 500"),
        ("^IXIC", "나스닥"),
        ("^DJI", "다우존스"),
        ("^SOX", "필라델피아 반도체"),
        ("^KS11", "코스피"),
        ("^KQ11", "코스닥"),
        ("KRW=X", "원/달러"),
        ("^VIX", "VIX 공포지수"),
    ]
    results = []
    for ticker, label in index_specs:
        q = get_quote(ticker, force_refresh=force_refresh)
        results.append(
            {
                "ticker": ticker,
                "name": label,
                "price": q["price"],
                "change_pct": q["change_pct"],
                "live": q.get("live", False),
            }
        )
    return results
