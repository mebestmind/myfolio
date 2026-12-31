"use client";

import { useEffect, useState } from "react";
import { ChevronRight, AlertTriangle, Calculator, Camera, CalendarDays, History, Activity } from "lucide-react";
import { formatKRW, formatPct, trendColor } from "@/lib/format";
import { api } from "@/lib/api";
import { TabKey } from "../BottomNav";

interface HomeTabProps {
  summary: any;
  indices: any[];
  strategies: any[];
  macro?: any;
  onNavigate: (tab: TabKey) => void;
  onOpenOcr: () => void;
  onSelectWaterDown: (holding: any) => void;
}

export default function HomeTab({
  summary,
  indices,
  strategies,
  macro,
  onNavigate,
  onOpenOcr,
  onSelectWaterDown,
}: HomeTabProps) {
  const [history, setHistory] = useState<any[]>([]);
  useEffect(() => {
    api.getStrategyHistory().then(setHistory).catch(() => {});
  }, [strategies]);

  const pa = summary?.portfolio_analysis;
  const underwater = pa?.underwater_holdings || [];
  const div = summary?.dividend_summary;
  const spMap = macro?.macro_map?.sp500;
  const marketHeadline = macro?.market_shocks?.headline;
  const upcomingCal = (macro?.calendar || []).slice(0, 4);

  return (
    <div className="space-y-3 pb-4">
      {/* 상단 지수 티커 바 */}
      <div className="bg-[#0B2050] text-white px-3 py-2 flex items-center gap-4 overflow-x-auto no-scrollbar text-xs">
        {indices.slice(0, 5).map((idx) => (
          <div key={idx.ticker} className="flex items-center gap-1.5 shrink-0">
            <span className="text-blue-200 font-medium">{idx.name}</span>
            <span className="font-bold">
              {idx.ticker === "KRW=X"
                ? `${idx.price.toLocaleString()}원`
                : idx.price.toLocaleString(undefined, { maximumFractionDigits: 1 })}
            </span>
            <span className={idx.change_pct >= 0 ? "text-red-400 font-semibold" : "text-sky-300 font-semibold"}>
              {formatPct(idx.change_pct)}
            </span>
          </div>
        ))}
      </div>

      {/* 딥 네이비 히어로 영역 */}
      <section className="bg-gradient-to-b from-[#102C6B] to-[#16377E] text-white px-4 pt-3 pb-5 -mt-3">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-blue-200 text-xs">미래에셋 · 메리츠 통합 관리</p>
            <h1 className="text-lg font-bold mt-0.5">
              {summary?.user_name || "투자자"}님, 오늘 포트폴리오 현황
            </h1>
          </div>
          <button
            onClick={onOpenOcr}
            className="flex items-center gap-1 bg-white/15 hover:bg-white/25 text-xs font-semibold px-3 py-1.5 rounded-full transition"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>잔고 캡처</span>
          </button>
        </div>

        {/* 3열 요약 타일 */}
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => onNavigate("assets")}
            className="bg-white/10 hover:bg-white/15 rounded-2xl p-3 text-left transition"
          >
            <div className="text-[11px] text-blue-200">주식·ETF 평가</div>
            <div className="text-sm font-bold mt-1">{formatKRW(pa?.total_value_krw || 0, true)}</div>
            <div className={`text-[11px] font-semibold mt-0.5 ${(pa?.total_return_pct || 0) >= 0 ? "text-red-300" : "text-sky-300"}`}>
              {formatPct(pa?.total_return_pct || 0)}
            </div>
          </button>

          <button
            onClick={() => onNavigate("strategy")}
            className="bg-white/10 hover:bg-white/15 rounded-2xl p-3 text-left transition"
          >
            <div className="text-[11px] text-blue-200">예상 월배당</div>
            <div className="text-sm font-bold mt-1 text-[#2DD4BF]">
              {formatKRW(div?.monthly_krw || 0, true)}
            </div>
            <div className="text-[11px] text-blue-200 mt-0.5">
              연 {formatKRW(div?.annual_krw || 0, true)}
            </div>
          </button>

          <button
            onClick={() => onNavigate("assets")}
            className="bg-white/10 hover:bg-white/15 rounded-2xl p-3 text-left transition"
          >
            <div className="text-[11px] text-blue-200">손실(물린) 종목</div>
            <div className="text-sm font-bold mt-1 text-amber-300">{underwater.length}개</div>
            <div className="text-[11px] text-blue-200 mt-0.5">
              전체 {pa?.holding_count || 0}종목 중
            </div>
          </button>
        </div>
      </section>

      <div className="px-4 space-y-3">
        {/* 손실(물린) 종목 빠른 점검 & 물타기 계산기 카드 */}
        {underwater.length > 0 && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-amber-100">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <h2 className="text-sm font-bold text-slate-900">손실 종목 탈출·물타기 점검</h2>
              </div>
              <span className="text-[11px] text-slate-400">종목 탭 → 평단가 계산</span>
            </div>
            <div className="divide-y divide-slate-100">
              {underwater.slice(0, 4).map((item: any) => (
                <button
                  key={item.ticker}
                  onClick={() => onSelectWaterDown(item)}
                  className="w-full py-2.5 flex items-center justify-between hover:bg-slate-50 rounded-lg px-1 transition text-left"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900">{item.name}</div>
                    <div className="text-xs text-slate-500">
                      비중 {item.weight_pct}% · 평가손익 {formatKRW(item.profit_krw, true)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="text-sm font-bold text-[#2563EB]">
                        {formatPct(item.return_pct)}
                      </div>
                      <div className="text-[11px] text-[#2557D6] flex items-center gap-0.5 justify-end">
                        <Calculator className="w-3 h-3" />
                        <span>물타기 계산</span>
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 오늘의 매크로 맵 한줄 요약 */}
        {spMap && (
          <button
            onClick={() => onNavigate("market")}
            className="w-full bg-white rounded-2xl p-3.5 shadow-sm border border-slate-100 text-left hover:border-blue-200 transition"
          >
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                <Activity className="w-3.5 h-3.5 text-[#2557D6]" />
                <span>매크로 맵 · S&amp;P500</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#111E32] text-white">
                  {spMap.status_label} ({spMap.avg_sigma >= 0 ? "+" : ""}{Number(spMap.avg_sigma).toFixed(2)}σ)
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </div>
            {marketHeadline && (
              <p className="text-[11px] text-slate-600 truncate">{marketHeadline}</p>
            )}
          </button>
        )}

        {/* 최근 전략 변경 이력 */}
        {history.length > 0 && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <History className="w-4 h-4 text-[#2557D6]" />
                <h2 className="text-sm font-bold text-slate-900">최근 전략 포트 변경</h2>
              </div>
              <button
                onClick={() => onNavigate("strategy")}
                className="text-xs font-semibold text-[#2557D6] flex items-center"
              >
                전략 보기 <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {history.slice(0, 3).map((h: any) => (
                <button
                  key={h.id}
                  onClick={() => onNavigate("strategy")}
                  className="w-full py-2 flex items-center justify-between text-left hover:bg-slate-50 rounded-lg px-1"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-bold text-slate-400 shrink-0">{h.date}</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-[#2557D6] shrink-0">
                      {h.portfolio_name}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 truncate">{h.summary}</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 오늘 시장 주요 지수 */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">오늘의 글로벌 시장</h2>
            <button
              onClick={() => onNavigate("market")}
              className="text-xs font-semibold text-[#2557D6] flex items-center"
            >
              시장 보기 <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {indices.slice(0, 4).map((idx) => (
              <div key={idx.ticker} className="bg-[#F2F5FA] rounded-xl p-3">
                <div className="text-xs text-slate-500">{idx.name}</div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">
                  {idx.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
                <div className={`text-xs font-bold mt-0.5 ${trendColor(idx.change_pct)}`}>
                  {formatPct(idx.change_pct)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 내 전략 포트 요약 */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-bold text-slate-900">내 전략 포트폴리오</h2>
            <button
              onClick={() => onNavigate("strategy")}
              className="text-xs font-semibold text-[#2557D6] flex items-center"
            >
              전체 보기 <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {strategies.map((p) => (
              <button
                key={p.id}
                onClick={() => onNavigate("strategy")}
                className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 rounded-lg px-1"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900">{p.name}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-[#2557D6]">
                      {p.risk_profile}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{p.targets?.length || 0}종목 구성</div>
                </div>
                <div className="text-right">
                  {p.kind === "DIVIDEND" ? (
                    <div className="text-sm font-bold text-[#0D9488]">
                      연 {p.expected_dividend_yield_pct}%
                    </div>
                  ) : p.kind === "PENSION" ? (
                    <div className="text-xs font-bold text-indigo-600">
                      위험 {p.risk_weight_pct}% · 안전 {p.safe_weight_pct}%
                    </div>
                  ) : (
                    <div className={`text-sm font-bold ${trendColor(p.weighted_return_pct)}`}>
                      {formatPct(p.weighted_return_pct)}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 다가오는 주요 일정 */}
        {upcomingCal.length > 0 && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 text-[#2557D6]" />
                <h2 className="text-sm font-bold text-slate-900">다가오는 주요 거시 일정</h2>
              </div>
              <button
                onClick={() => onNavigate("market")}
                className="text-xs font-semibold text-[#2557D6] flex items-center"
              >
                일정 전체 <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {upcomingCal.map((ev: any) => (
                <div key={`${ev.date}-${ev.title}`} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded shrink-0 ${
                        ev.importance === "high"
                          ? "bg-[#102C6B] text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {ev.category}
                    </span>
                    <span className="text-xs font-bold text-slate-800 truncate">{ev.title}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-extrabold text-[#2557D6]">{ev.dday}</span>
                    <span className="text-[10px] text-slate-400 ml-1.5">{ev.date.slice(5)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
