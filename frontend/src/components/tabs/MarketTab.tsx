"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { formatPct, trendColor } from "@/lib/format";

interface MarketTabProps {
  indices: any[];
  macro: any;
}

export default function MarketTab({ indices, macro }: MarketTabProps) {
  const [subTab, setSubTab] = useState<"macro" | "etf">("macro");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [quote, setQuote] = useState<any>(null);

  const handleSearch = async (val: string) => {
    setQuery(val);
    const res = await api.searchSymbols(val);
    setResults(res.results || []);
  };

  const fetchQuote = async (ticker: string, name: string) => {
    const data = await api.getQuote(ticker);
    setQuote({ ...data, name });
  };

  return (
    <div className="space-y-3 pb-6">
      {/* 상단 카테고리 탭 (IMG_2244 스타일) */}
      <div className="bg-[#102C6B] px-4 pb-3 pt-1">
        <div className="grid grid-cols-2 bg-white/10 p-1 rounded-xl">
          <button
            onClick={() => setSubTab("macro")}
            className={`py-1.5 text-xs font-bold rounded-lg transition ${
              subTab === "macro" ? "bg-white text-[#102C6B]" : "text-blue-100"
            }`}
          >
            매크로 · FOMC
          </button>
          <button
            onClick={() => setSubTab("etf")}
            className={`py-1.5 text-xs font-bold rounded-lg transition ${
              subTab === "etf" ? "bg-white text-[#102C6B]" : "text-blue-100"
            }`}
          >
            지수 · 종목 시세
          </button>
        </div>
      </div>

      <div className="px-4 space-y-3">
        {subTab === "macro" && macro && (
          <>
            {/* FOMC 기준금리 카드 (IMG_2225 스타일) */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-bold text-slate-900">미국 기준금리 목표 범위</h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-[#2557D6]">
                  FOMC
                </span>
              </div>
              <div className="text-2xl font-extrabold text-[#16377E] mb-3">
                {macro.fomc.target_range}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#F2F5FA] rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">실효 연방기금</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{macro.fomc.effective_rate}</div>
                </div>
                <div className="bg-[#F2F5FA] rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">미국채 2년</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{macro.fomc.us2y}</div>
                </div>
                <div className="bg-[#F2F5FA] rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">미국채 10년</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{macro.fomc.us10y}</div>
                </div>
              </div>
            </div>

            {/* 세 축의 최근 방향 (IMG_2247 스타일) */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 mb-1">매크로 3축 방향성</h2>
              <p className="text-[11px] text-slate-500 mb-3">유동성 · 금리 · 이익 축별 현재 균형 상태</p>
              <div className="grid grid-cols-3 gap-2">
                {macro.axes.map((ax: any) => (
                  <div key={ax.name} className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-3 text-center">
                    <div className="text-xs font-bold text-slate-800">{ax.name}</div>
                    <div
                      className={`text-sm font-extrabold mt-1 ${
                        ax.status === "우호" ? "text-emerald-600" : "text-amber-600"
                      }`}
                    >
                      {ax.status === "우호" ? "▲ 우호" : "● 중립"}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                      유리 {ax.favorable} · 불리 {ax.unfavorable}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 핵심 지표 타일 (IMG_2250~2255 스타일) */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 mb-3">핵심 시장 · 매크로 지표</h2>
              <div className="grid grid-cols-2 gap-2">
                {macro.key_indicators.map((ind: any) => (
                  <div
                    key={ind.name}
                    className={`rounded-xl p-3 border ${
                      ind.alert
                        ? "border-orange-300 bg-orange-50/40"
                        : "border-slate-100 bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="text-[10px] text-slate-400">{ind.group}</div>
                    <div className="text-xs font-bold text-slate-800 mt-0.5 truncate">{ind.name}</div>
                    <div className="text-sm font-extrabold text-slate-900 mt-1">{ind.value}</div>
                    <div
                      className={`text-[11px] font-bold mt-0.5 ${
                        ind.change.startsWith("+") ? "text-[#DC2626]" : "text-[#2563EB]"
                      }`}
                    >
                      {ind.change}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {subTab === "etf" && (
          <>
            {/* 종목 / ETF 빠른 시세 검색 */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 mb-2">국내 · 미국 주식/ETF 시세 조회</h2>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  value={query}
                  onChange={(e) => handleSearch(e.target.value)}
                  placeholder="종목명 또는 티커 검색 (예: 삼성전자, NVDA, TIGER)"
                  className="w-full border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm"
                />
              </div>

              {results.length > 0 && (
                <div className="mt-2 divide-y divide-slate-100 border border-slate-100 rounded-xl max-h-48 overflow-y-auto">
                  {results.map((r) => (
                    <button
                      key={r.ticker}
                      onClick={() => fetchQuote(r.ticker, r.name)}
                      className="w-full px-3 py-2 flex items-center justify-between text-xs hover:bg-blue-50 text-left"
                    >
                      <span className="font-bold text-slate-800">{r.name}</span>
                      <span className="text-slate-500">
                        {r.ticker} · {r.asset_type}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {quote && (
                <div className="mt-3 p-3.5 rounded-xl bg-[#F2F5FA] flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{quote.name}</div>
                    <div className="text-xs text-slate-500">{quote.ticker}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold text-slate-900">
                      {quote.currency === "USD"
                        ? `$${quote.price.toLocaleString()}`
                        : `${Math.round(quote.price).toLocaleString()}원`}
                    </div>
                    <div className={`text-xs font-bold ${trendColor(quote.change_pct)}`}>
                      {formatPct(quote.change_pct)}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 전체 주요 지수 리스트 */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 mb-2">주요 글로벌 지수 · 환율</h2>
              <div className="divide-y divide-slate-100">
                {indices.map((idx) => (
                  <div key={idx.ticker} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{idx.name}</div>
                      <div className="text-[11px] text-slate-400">{idx.ticker}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-slate-900">
                        {idx.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </div>
                      <div className={`font-bold ${trendColor(idx.change_pct)}`}>
                        {formatPct(idx.change_pct)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
