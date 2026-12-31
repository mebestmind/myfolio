// Cloudflare Pages Function: GET /api/quote?tickers=005930.KS,NVDA,KRW=X,^KS11
const NAVER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
  Referer: "https://m.stock.naver.com/",
};

function parseNum(val, fallback = 0) {
  if (val === null || val === undefined) return fallback;
  const n = Number(String(val).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : fallback;
}

function extractKrCode(ticker) {
  const t = ticker.trim().toUpperCase();
  if (t.endsWith(".KS") || t.endsWith(".KQ")) return t.slice(0, -3);
  if (t.length === 6 && /^[0-9A-Z]+$/.test(t) && /\d/.test(t)) return t;
  return null;
}

async function fetchNaver(ticker) {
  const t = ticker.trim().toUpperCase();
  let url = "";
  if (t === "^KS11") {
    url = "https://m.stock.naver.com/api/index/KOSPI/basic";
  } else if (t === "^KQ11") {
    url = "https://m.stock.naver.com/api/index/KOSDAQ/basic";
  } else {
    const code = extractKrCode(t);
    if (!code) return null;
    url = `https://m.stock.naver.com/api/stock/${code}/basic`;
  }

  try {
    const res = await fetch(url, { headers: NAVER_HEADERS });
    if (!res.ok) return null;
    const data = await res.json();
    const price = parseNum(data.closePrice);
    if (price <= 0) return null;

    let diff = parseNum(data.compareToPreviousClosePrice);
    let pct = parseNum(data.fluctuationsRatio);
    const cmpCode = String(data?.compareToPreviousPrice?.code || "");
    if (cmpCode === "4" || cmpCode === "5") {
      if (diff > 0) diff = -diff;
      if (pct > 0) pct = -pct;
    }

    return {
      ticker,
      price: Math.round(price * 100) / 100,
      prev_close: Math.round((price - diff) * 100) / 100,
      change_pct: Math.round(pct * 100) / 100,
      currency: "KRW",
      live: true,
      source: "naver",
    };
  } catch {
    return null;
  }
}

async function fetchYahoo(ticker) {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      ticker
    )}?range=5d&interval=1d`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    const closes = json?.chart?.result?.[0]?.indicators?.quote?.[0]?.close?.filter(
      (v) => typeof v === "number" && Number.isFinite(v)
    );
    const price = meta?.regularMarketPrice ?? (closes?.length ? closes[closes.length - 1] : 0);
    const prev =
      (meta?.previousClose > 0 ? meta.previousClose : null) ??
      (closes?.length >= 2 ? closes[closes.length - 2] : null) ??
      meta?.chartPreviousClose ??
      price;

    if (!price || price <= 0) return null;
    const pct = prev > 0 ? ((price - prev) / prev) * 100 : 0;
    const currency =
      ticker.endsWith(".KS") || ticker.endsWith(".KQ") || ticker === "KRW=X" ? "KRW" : "USD";

    return {
      ticker,
      price: Math.round(price * 100) / 100,
      prev_close: Math.round(prev * 100) / 100,
      change_pct: Math.round(pct * 100) / 100,
      currency,
      live: true,
      source: "yahoo",
    };
  } catch {
    return null;
  }
}

async function fetchQuote(ticker) {
  const isKr = ticker.toUpperCase() === "^KS11" || ticker.toUpperCase() === "^KQ11" || !!extractKrCode(ticker);
  if (isKr) {
    const naver = await fetchNaver(ticker);
    if (naver) return naver;
  }
  return await fetchYahoo(ticker);
}

async function fetchYahooChart(ticker, range = "1y", interval = "1d") {
  const safeRange = ["1d", "5d", "1mo", "3mo", "6mo", "1y", "3y", "5y"].includes(range)
    ? range
    : "1y";
  const safeInterval = ["5m", "15m", "1d", "1wk", "1mo"].includes(interval)
    ? interval
    : safeRange === "1d"
    ? "5m"
    : "1d";

  const tryOne = async (tk) => {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        tk
      )}?range=${safeRange}&interval=${safeInterval}`;
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
      if (!res.ok) return null;
      const json = await res.json();
      const result = json?.chart?.result?.[0];
      if (!result) return null;
      const meta = result.meta || {};
      const ts = result.timestamp || [];
      const closes = result.indicators?.quote?.[0]?.close || [];
      const points = [];
      for (let i = 0; i < ts.length; i++) {
        const c = closes[i];
        if (typeof c !== "number" || !Number.isFinite(c) || c <= 0) continue;
        const dt = new Date(ts[i] * 1000);
        const dStr =
          safeRange === "1d"
            ? `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`
            : dt.toISOString().slice(0, 10);
        points.push({ d: dStr, c: Math.round(c * 100) / 100 });
      }
      if (points.length === 0) return null;
      const last = points[points.length - 1].c;
      const prev =
        (meta.previousClose > 0 ? meta.previousClose : null) ??
        (safeRange !== "1d" && points.length >= 2 ? points[points.length - 2].c : null) ??
        meta.chartPreviousClose ??
        last;
      const pct = prev > 0 ? ((last - prev) / prev) * 100 : 0;
      const currency =
        tk.endsWith(".KS") || tk.endsWith(".KQ") || tk === "KRW=X" ? "KRW" : "USD";
      const allC = points.map((p) => p.c);
      return {
        ticker: tk,
        price: Math.round((meta.regularMarketPrice ?? last) * 100) / 100,
        change_pct: Math.round(pct * 100) / 100,
        currency,
        high52w: meta.fiftyTwoWeekHigh ?? Math.max(...allC),
        low52w: meta.fiftyTwoWeekLow ?? Math.min(...allC),
        live: true,
        points,
      };
    } catch {
      return null;
    }
  };

  const t = ticker.trim().toUpperCase();
  if (/^\d{6}$/.test(t)) {
    return (await tryOne(`${t}.KS`)) || (await tryOne(`${t}.KQ`));
  }
  return await tryOne(t);
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);

  // 실시간 종목/ETF 차트 조회: GET /api/quote?chart=1&ticker=005930.KS&range=1y&interval=1d
  if (url.searchParams.get("chart") === "1") {
    const tk = (url.searchParams.get("ticker") || "").trim();
    const range = url.searchParams.get("range") || "1y";
    const interval = url.searchParams.get("interval") || "1d";
    if (!tk) {
      return new Response(JSON.stringify({ error: "ticker required", points: [] }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    const chart = await fetchYahooChart(tk, range, interval);
    return new Response(JSON.stringify(chart || { ticker: tk, points: [], live: false }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=30",
      },
    });
  }

  const raw = url.searchParams.get("tickers") || "";
  const tickers = [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 40);

  if (tickers.length === 0) {
    return new Response(JSON.stringify({ quotes: {} }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const results = await Promise.all(tickers.map((t) => fetchQuote(t)));
  const quotes = {};
  tickers.forEach((t, i) => {
    if (results[i]) quotes[t] = results[i];
  });

  return new Response(JSON.stringify({ quotes }), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=30",
    },
  });
}
