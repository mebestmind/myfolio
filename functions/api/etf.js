// Cloudflare Pages Function:
//   GET /api/etf?q=<검색어>&brand=<운용사>  -> 국내 상장 전체 ETF(1,200+개) 실시간 검색
//   GET /api/etf?code=<6자리코드>          -> 특정 ETF 실시간 상세 정보 + 구성종목 Top 10

const NAVER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  Referer: "https://m.stock.naver.com/",
};

let etfListCache = { ts: 0, items: [] };

async function getAllKoreanEtfs() {
  const now = Date.now();
  if (etfListCache.items.length > 0 && now - etfListCache.ts < 300_000) {
    return etfListCache.items;
  }
  const url =
    "https://finance.naver.com/api/sise/etfItemList.nhn?etfType=0&targetColumn=market_sum&sortOrder=desc";
  const res = await fetch(url, { headers: NAVER_HEADERS });
  if (!res.ok) return etfListCache.items;
  const buf = await res.arrayBuffer();
  let text = "";
  try {
    text = new TextDecoder("euc-kr").decode(buf);
  } catch {
    text = new TextDecoder("utf-8").decode(buf);
  }
  const json = JSON.parse(text);
  const list = json?.result?.etfItemList || [];
  const mapped = list.map((it) => ({
    code: String(it.itemcode || ""),
    ticker: `${it.itemcode}.KS`,
    name: String(it.itemname || ""),
    price: Number(it.nowVal || 0),
    change_pct: Number(it.changeRate || 0),
    nav: Number(it.nav || 0),
    return_3m: it.threeMonthEarnRate !== undefined && it.threeMonthEarnRate !== null ? Number(it.threeMonthEarnRate) : null,
    market_sum_eok: Number(it.marketSum || 0),
    volume: Number(it.quant || 0),
  }));
  if (mapped.length > 0) {
    etfListCache = { ts: now, items: mapped };
  }
  return mapped;
}

async function getEtfDetail(code) {
  const cleanCode = String(code || "")
    .replace(/\.(KS|KQ)$/i, "")
    .trim()
    .toUpperCase();
  if (!/^[0-9A-Z]{6}$/.test(cleanCode)) return null;

  const [analysisRes, basicRes] = await Promise.all([
    fetch(`https://m.stock.naver.com/api/stock/${cleanCode}/etfAnalysis`, {
      headers: NAVER_HEADERS,
    }),
    fetch(`https://m.stock.naver.com/api/stock/${cleanCode}/basic`, {
      headers: NAVER_HEADERS,
    }),
  ]);

  if (!analysisRes.ok) return null;
  const a = await analysisRes.json();
  const b = basicRes.ok ? await basicRes.json() : {};

  const parseNum = (v) => {
    const n = Number(String(v ?? "").replace(/,/g, "").trim());
    return Number.isFinite(n) ? n : 0;
  };
  let pct = parseNum(b.fluctuationsRatio);
  const cmpCode = String(b?.compareToPreviousPrice?.code || "");
  if ((cmpCode === "4" || cmpCode === "5") && pct > 0) pct = -pct;

  const holdings = (a.etfTop10MajorConstituentAssets || []).map((h) => ({
    seq: h.seq,
    code: h.itemCode || "",
    name: h.itemName || "",
    weight: h.etfWeight && h.etfWeight !== "-" ? String(h.etfWeight) : "",
    shares: h.stockCount && h.stockCount !== "-" ? String(h.stockCount) : "",
  }));

  const sectors = (a.sectorPortfolioList || []).slice(0, 6).map((s) => ({
    name: s.name || s.sectorName || "",
    weight: Number(s.weight || s.ratio || 0),
  }));

  const returns = (a.returnPerformanceList || []).map((r) => ({
    label: r.period || r.name || r.key || "",
    value: r.value ?? r.returnRate ?? null,
  }));

  const summary = String(a.etfSummary || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .trim();

  return {
    code: cleanCode,
    ticker: `${cleanCode}.KS`,
    name: a.itemName || b.stockName || cleanCode,
    issuer: a.issuerName || "",
    listed_date: a.listedDate || "",
    base_index: a.etfBaseIndex || "",
    summary,
    price: parseNum(b.closePrice) || Number(a.nav || 0),
    change_pct: Math.round(pct * 100) / 100,
    nav: Number(a.nav || 0),
    market_value: a.marketValue || a.totalNav || "",
    total_fee: a.totalFee !== undefined && a.totalFee !== null ? Number(a.totalFee) : null,
    deviation_rate:
      a.deviationRate !== undefined && a.deviationRate !== null
        ? `${a.deviationSign || ""}${a.deviationRate}%`
        : "",
    chase_error_rate: a.chaseErrorRate ?? null,
    dividend: a.dividend || null,
    returns,
    sectors,
    holdings,
  };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const code = (url.searchParams.get("code") || "").trim();

  if (code) {
    try {
      const detail = await getEtfDetail(code);
      if (!detail) {
        return new Response(JSON.stringify({ error: "ETF 정보를 찾을 수 없습니다." }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(detail), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=120",
        },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: String(err) }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const brand = (url.searchParams.get("brand") || "").trim().toUpperCase();

  try {
    const all = await getAllKoreanEtfs();
    const filtered = all.filter((it) => {
      if (brand && brand !== "전체" && brand !== "ALL") {
        if (!it.name.toUpperCase().includes(brand)) return false;
      }
      if (!q) return true;
      return it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q);
    });
    return new Response(
      JSON.stringify({
        total: all.length,
        matched: filtered.length,
        items: filtered.slice(0, 30),
      }),
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=120",
        },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ total: 0, matched: 0, items: [], error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
