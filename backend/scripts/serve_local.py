"""
로컬 실행용 통합 서버 (http://localhost:3000)
- frontend/out 정적 파일 서빙
- /api/quote?tickers=... (국내 네이버 증권 + 미국/해외 Yahoo Finance 실시간 배치 시세)
- /api/quote?chart=1&ticker=...&range=...&interval=... (실시간 종목/ETF 차트)
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "frontend" / "out"

NAVER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Referer": "https://m.stock.naver.com/",
}
YAHOO_HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}


def _parse_num(val, fallback=0.0):
    try:
        return float(str(val).replace(",", "").strip())
    except Exception:
        return fallback


def _kr_code(ticker: str):
    t = ticker.strip().upper()
    if t.endswith(".KS") or t.endswith(".KQ"):
        return t[:-3]
    if len(t) == 6 and re.fullmatch(r"[0-9A-Z]{6}", t) and any(c.isdigit() for c in t):
        return t
    return None


def _fetch_naver(client: httpx.Client, ticker: str):
    t = ticker.strip().upper()
    if t == "^KS11":
        url = "https://m.stock.naver.com/api/index/KOSPI/basic"
    elif t == "^KQ11":
        url = "https://m.stock.naver.com/api/index/KOSDAQ/basic"
    else:
        code = _kr_code(t)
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


def _fetch_yahoo_quote(client: httpx.Client, ticker: str):
    try:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?range=5d&interval=1d"
        res = client.get(url, headers=YAHOO_HEADERS)
        if res.status_code != 200:
            return None
        result = ((res.json().get("chart") or {}).get("result") or [None])[0]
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


def _fetch_yahoo_chart(client: httpx.Client, ticker: str, rng: str, iv: str):
    safe_r = rng if rng in ("1d", "5d", "1mo", "3mo", "6mo", "1y", "3y", "5y") else "1y"
    safe_i = iv if iv in ("5m", "15m", "1d", "1wk", "1mo") else ("5m" if safe_r == "1d" else "1d")

    def try_one(tk: str):
        try:
            url = f"https://query1.finance.yahoo.com/v8/finance/chart/{tk}?range={safe_r}&interval={safe_i}"
            res = client.get(url, headers=YAHOO_HEADERS)
            if res.status_code != 200:
                return None
            result = ((res.json().get("chart") or {}).get("result") or [None])[0]
            if not result:
                return None
            meta = result.get("meta") or {}
            ts_list = result.get("timestamp") or []
            closes = (((result.get("indicators") or {}).get("quote") or [{}])[0].get("close") or [])
            pts = []
            for ts, c in zip(ts_list, closes):
                if isinstance(c, (int, float)) and c > 0:
                    dt = datetime.fromtimestamp(ts, tz=timezone.utc)
                    d_str = dt.strftime("%H:%M") if safe_r == "1d" else dt.strftime("%Y-%m-%d")
                    pts.append({"d": d_str, "c": round(float(c), 2)})
            if not pts:
                return None
            last = pts[-1]["c"]
            prev = (
                meta.get("previousClose")
                or (pts[-2]["c"] if (safe_r != "1d" and len(pts) >= 2) else None)
                or meta.get("chartPreviousClose")
                or last
            )
            pct = ((last - prev) / prev * 100.0) if prev and prev > 0 else 0.0
            currency = "KRW" if (tk.endswith(".KS") or tk.endswith(".KQ") or tk == "KRW=X") else "USD"
            all_c = [p["c"] for p in pts]
            return {
                "ticker": tk,
                "price": round(float(meta.get("regularMarketPrice") or last), 2),
                "change_pct": round(float(pct), 2),
                "currency": currency,
                "high52w": meta.get("fiftyTwoWeekHigh") or max(all_c),
                "low52w": meta.get("fiftyTwoWeekLow") or min(all_c),
                "live": True,
                "points": pts,
            }
        except Exception:
            return None

    t = ticker.strip().upper()
    if re.fullmatch(r"\d{6}", t):
        return try_one(f"{t}.KS") or try_one(f"{t}.KQ")
    return try_one(t)


class MyFolioHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(OUT_DIR), **kwargs)

    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/quote":
            qs = parse_qs(parsed.query)
            with httpx.Client(timeout=8.0, follow_redirects=True) as client:
                if qs.get("chart", [""])[0] == "1":
                    tk = qs.get("ticker", [""])[0].strip()
                    rng = qs.get("range", ["1y"])[0]
                    iv = qs.get("interval", ["1d"])[0]
                    res = _fetch_yahoo_chart(client, tk, rng, iv) if tk else None
                    self._send_json(res or {"ticker": tk, "points": [], "live": False})
                    return

                raw = qs.get("tickers", [""])[0]
                tickers = [s.strip() for s in raw.split(",") if s.strip()][:40]
                out = {}
                for tk in tickers:
                    q = None
                    if tk.upper() in ("^KS11", "^KQ11") or _kr_code(tk):
                        q = _fetch_naver(client, tk)
                    if not q:
                        q = _fetch_yahoo_quote(client, tk)
                    if q:
                        out[tk] = q
                self._send_json({"quotes": out})
            return

        super().do_GET()

    def log_message(self, format, *args):
        return


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 3000), MyFolioHandler)
    print(f"LOCAL_SERVER_OK: http://localhost:3000 (serving {OUT_DIR} + live /api/quote)")
    server.serve_forever()


if __name__ == "__main__":
    main()
