"use client";

import { useState, useEffect } from "react";
import { Search, ChevronDown, ChevronUp, Layers } from "lucide-react";
import { api } from "@/lib/api";
import { POPULAR_SYMBOLS } from "@/lib/store";
import { formatPct, trendColor } from "@/lib/format";
import { StockChartCard, MultiReturnChart } from "@/components/StockChartCard";

const BRANDS = ["전체", "KODEX", "TIGER", "ACE", "RISE", "SOL", "TIMEFOLIO", "KoAct", "미국 ETF"] as const;
type BrandType = (typeof BRANDS)[number];

function fmtMarketSum(eok: number) {
  if (!eok || eok <= 0) return "";
  if (eok >= 10000) return `${(eok / 10000).toFixed(1)}조`;
  return `${Math.round(eok).toLocaleString()}억`;
}

export default function EtfInspector() {
  const [brand, setBrand] = useState<BrandType>("전체");
  const [query, setQuery] = useState("");
  const [totalCount, setTotalCount] = useState<number>(0);
  const [items, setItems] = useState<any[]>([]);
  const [listLoading, setListLoading] = useState(false);

  const [selectedCode, setSelectedCode] = useState<string>("360750");
  const [selectedName, setSelectedName] = useState<string>("TIGER 미국S&P500");
  const [selectedTicker, setSelectedTicker] = useState<string>("360750.KS");
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const [compareItems, setCompareItems] = useState<{ ticker: string; name: string }[]>([
    { ticker: "360750.KS", name: "TIGER 미국S&P500" },
    { ticker: "069500.KS", name: "KODEX 200" },
  ]);

  // 국내 상장 전체 ETF 실시간 검색 (디바운스)
  useEffect(() => {
    if (brand === "미국 ETF") {
      const usEtfs = POPULAR_SYMBOLS.filter((s) => s.asset_type === "ETF" && s.market === "US")
        .filter((s) => {
          const q = query.trim().toLowerCase();
          return !q || s.name.toLowerCase().includes(q) || s.ticker.toLowerCase().includes(q);
        })
        .map((s) => ({
          code: s.ticker,
          ticker: s.ticker,
          name: s.name,
          price: 0,
          change_pct: 0,
          market_sum_eok: 0,
          isUs: true,
        }));
      setItems(usEtfs);
      return;
    }

    let alive = true;
    const timer = setTimeout(() => {
      setListLoading(true);
      api
        .searchEtfs(query, brand)
        .then((res) => {
          if (!alive) return;
          setTotalCount(res.total || 0);
          setItems(res.items || []);
        })
        .finally(() => {
          if (alive) setListLoading(false);
        });
    }, 220);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, brand]);

  // 선택된 국내 ETF 실시간 상세 + 구성종목 조회
  useEffect(() => {
    if (!selectedCode || !/^[0-9A-Z]{6}$/.test(selectedCode)) {
      setDetail(null);
      return;
    }
    let alive = true;
    setDetailLoading(true);
    setSummaryOpen(false);
    api
      .getEtfDetail(selectedCode)
      .then((res) => {
        if (!alive) return;
        setDetail(res);
      })
      .finally(() => {
        if (alive) setDetailLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedCode]);

  const handleSelectEtf = (it: any) => {
    setSelectedName(it.name);
    setSelectedTicker(it.ticker);
    setSelectedCode(it.isUs ? "" : it.code);
  };

  const toggleCompare = (it: any) => {
    const exists = compareItems.some((x) => x.ticker === it.ticker);
    if (exists) {
      setCompareItems((prev) => prev.filter((x) => x.ticker !== it.ticker));
    } else {
      setCompareItems((prev) => [...prev.slice(-5), { ticker: it.ticker, name: it.name }]);
    }
  };

  const divYield =
    detail?.dividend?.dividendYieldTtm ??
    detail?.dividend?.yield ??
    detail?.dividend?.annualYield ??
    null;

  return (
    <div className="space-y-3">
      {/* 1. 국내 상장 전체 ETF 실시간 검색 카드 */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            실시간 ETF 검색 · 구성종목 조회
          </h2>
          <span className="text-[11px] text-slate-400">
            {totalCount > 0 ? `국내 ${totalCount.toLocaleString()}개 전종목` : "네이버 증권 실시간"}
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ETF 이름 또는 코드 검색 (예: S&P500, 반도체, KoAct, 360750)"
            className="w-full border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm"
          />
        </div>

        {/* 운용사 필터 칩 */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {BRANDS.map((b) => (
            <button
              key={b}
              onClick={() => setBrand(b)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 transition ${
                brand === b
                  ? "bg-[#102C6B] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {b}
            </button>
          ))}
        </div>

        {/* 검색 결과 목록 */}
        {listLoading ? (
          <div className="py-6 text-center text-xs text-slate-400">
            실시간 ETF 목록을 불러오는 중...
          </div>
        ) : items.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            검색 결과가 없습니다.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto border border-slate-100 rounded-xl px-2">
            {items.map((it) => {
              const isSelected = selectedTicker === it.ticker;
              const picked = compareItems.some((x) => x.ticker === it.ticker);
              return (
                <div
                  key={it.ticker}
                  className={`py-2 flex items-center justify-between gap-2 text-xs ${
                    isSelected ? "bg-blue-50/70 -mx-2 px-2 rounded-lg" : ""
                  }`}
                >
                  <button
                    onClick={() => handleSelectEtf(it)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="font-bold text-slate-900 truncate">{it.name}</div>
                    <div className="text-[10.5px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                      <span>{it.code}</span>
                      {it.market_sum_eok > 0 && <span>· 순자산 {fmtMarketSum(it.market_sum_eok)}</span>}
                      {it.return_3m !== null && it.return_3m !== undefined && (
                        <span className={trendColor(it.return_3m)}>
                          · 3M {it.return_3m >= 0 ? "+" : ""}
                          {Number(it.return_3m).toFixed(1)}%
                        </span>
                      )}
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    {it.price > 0 && (
                      <div className="text-right">
                        <div className="font-bold text-slate-900">
                          {Math.round(it.price).toLocaleString()}원
                        </div>
                        <div className={`text-[10.5px] font-bold ${trendColor(it.change_pct)}`}>
                          {formatPct(it.change_pct)}
                        </div>
                      </div>
                    )}
                    <button
                      onClick={() => toggleCompare(it)}
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition ${
                        picked
                          ? "bg-[#2557D6] text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-blue-50"
                      }`}
                    >
                      {picked ? "비교중" : "+비교"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. 선택 ETF 실시간 상세 정보 + 구성종목 Top 10 */}
      {selectedCode && (
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
          {detailLoading ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {selectedName}의 구성종목과 상세 정보를 불러오는 중...
            </div>
          ) : detail ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-[15px] font-extrabold text-slate-900">{detail.name}</h3>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                      {detail.code}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {detail.issuer}
                    {detail.base_index ? ` · 기초지수: ${detail.base_index}` : ""}
                    {detail.listed_date
                      ? ` · 상장 ${detail.listed_date.slice(0, 4)}.${detail.listed_date.slice(4, 6)}.${detail.listed_date.slice(6, 8)}`
                      : ""}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-base font-black text-slate-900">
                    {Math.round(detail.price).toLocaleString()}원
                  </div>
                  <div className={`text-xs font-bold ${trendColor(detail.change_pct)}`}>
                    {formatPct(detail.change_pct)}
                  </div>
                </div>
              </div>

              {/* 4열 핵심 지표 */}
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2">
                  <div className="text-[9.5px] text-slate-400">순자산</div>
                  <div className="text-[11px] font-extrabold text-slate-900 mt-0.5 truncate">
                    {detail.market_value || "-"}
                  </div>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2">
                  <div className="text-[9.5px] text-slate-400">총보수</div>
                  <div className="text-[11px] font-extrabold text-slate-900 mt-0.5">
                    {detail.total_fee !== null ? `${detail.total_fee}%` : "-"}
                  </div>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2">
                  <div className="text-[9.5px] text-slate-400">괴리율</div>
                  <div className="text-[11px] font-extrabold text-slate-900 mt-0.5">
                    {detail.deviation_rate || "-"}
                  </div>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2">
                  <div className="text-[9.5px] text-slate-400">연 분배율</div>
                  <div className="text-[11px] font-extrabold text-[#0D9488] mt-0.5">
                    {divYield !== null ? `${divYield}%` : "-"}
                  </div>
                </div>
              </div>

              {/* 구성종목 Top 10 */}
              {detail.holdings?.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                      <Layers className="w-3.5 h-3.5 text-[#2557D6]" />
                      <span>구성종목 Top {detail.holdings.length}</span>
                    </div>
                    <span className="text-[10px] text-slate-400">운용사 PDF 공시 기준</span>
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl px-3">
                    {detail.holdings.map((h: any, idx: number) => {
                      const wNum = Number(String(h.weight || "").replace(/[^0-9.]/g, ""));
                      return (
                        <div key={`${h.name}-${idx}`} className="py-2 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[10px] font-bold text-slate-400 w-4 shrink-0">
                                {idx + 1}
                              </span>
                              <span className="font-bold text-slate-800 truncate">{h.name}</span>
                              {h.code && (
                                <span className="text-[10px] text-slate-400 shrink-0">{h.code}</span>
                              )}
                            </div>
                            <span className="text-xs font-extrabold text-[#16377E] shrink-0">
                              {h.weight
                                ? h.weight.includes("%")
                                  ? h.weight
                                  : `${h.weight}%`
                                : h.shares
                                ? `${Number(String(h.shares).replace(/,/g, "")).toLocaleString()}주`
                                : "-"}
                            </span>
                          </div>
                          {Number.isFinite(wNum) && wNum > 0 && (
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#2557D6]/75 rounded-full"
                                style={{ width: `${Math.min(100, wNum * 2.5)}%` }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 섹터 비중 */}
              {detail.sectors?.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-500">주요 섹터 비중</div>
                  <div className="flex flex-wrap gap-1.5">
                    {detail.sectors
                      .filter((s: any) => s.name && s.weight > 0)
                      .map((s: any) => (
                        <span
                          key={s.name}
                          className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700"
                        >
                          {s.name} <b>{s.weight.toFixed(1)}%</b>
                        </span>
                      ))}
                  </div>
                </div>
              )}

              {/* 상품 개요 접이식 */}
              {detail.summary && (
                <div className="border-t border-slate-100 pt-2">
                  <button
                    onClick={() => setSummaryOpen((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-bold text-slate-700 py-0.5"
                  >
                    <span>ETF 상품 개요</span>
                    {summaryOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                  {summaryOpen && (
                    <p className="mt-1.5 text-[11.5px] text-slate-600 whitespace-pre-line leading-relaxed">
                      {detail.summary}
                    </p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="py-6 text-center text-xs text-slate-400">
              상세 정보를 불러오지 못했습니다.
            </div>
          )}
        </div>
      )}

      {/* 3. 선택 ETF 실시간 주가 차트 */}
      {selectedTicker && (
        <StockChartCard
          ticker={selectedTicker}
          name={selectedName}
          initialPrice={detail?.price}
          initialChangePct={detail?.change_pct}
        />
      )}

      {/* 4. 다중 ETF 수익률 곡선 겹쳐 보기 */}
      {compareItems.length > 0 && (
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
          <MultiReturnChart
            items={compareItems}
            onRemove={(tk) => setCompareItems((prev) => prev.filter((x) => x.ticker !== tk))}
          />
        </div>
      )}
    </div>
  );
}
