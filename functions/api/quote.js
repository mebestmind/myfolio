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
      meta?.chartPreviousClose ??
      meta?.previousClose ??
      (closes?.length >= 2 ? closes[closes.length - 2] : price);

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

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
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
