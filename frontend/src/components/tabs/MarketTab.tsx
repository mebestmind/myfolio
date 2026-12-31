"use client";

import { useState } from "react";
import {
  Search,
  LayoutGrid,
  Flame,
  CalendarDays,
  Percent,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { api } from "@/lib/api";
import { POPULAR_SYMBOLS } from "@/lib/store";
import { formatPct, trendColor } from "@/lib/format";
import MacroModelCharts from "@/components/MacroModelCharts";

interface MarketTabProps {
  indices: any[];
  macro: any;
}

type TopCategory = "macro" | "stock" | "etf";
type MacroSubTab = "overview" | "hot" | "calendar" | "fomc";
type IndexKey = "sp500" | "nasdaq" | "nasdaq100";

const SIGMA_BUCKETS = [
  { idx: 0, label: "크게 쌈", range: "≤-2σ" },
  { idx: 1, label: "쌈", range: "-2~-1σ" },
  { idx: 2, label: "중립", range: "-1~+1σ" },
  { idx: 3, label: "비쌈", range: "+1~+2σ" },
  { idx: 4, label: "크게 비쌈", range: "≥+2σ" },
];

const INDEX_TABS: { key: IndexKey; label: string }[] = [
  { key: "sp500", label: "S&P500" },
  { key: "nasdaq", label: "나스닥" },
  { key: "nasdaq100", label: "나스닥100" },
];

function formatSignedSigma(val: number) {
  const n = Number(val) || 0;
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}σ`;
}

function formatSignedPct(val: number) {
  const n = Number(val) || 0;
  return `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
}

function shockCardStyle(level: string) {
  if (level === "alert") {
    return {
      box: "bg-[#FEF2F2] border-[#FECACA]",
      badge: "text-[#DC2626]",
    };
  }
  if (level === "warn") {
    return {
      box: "bg-[#FFFBEB] border-[#FDE68A]",
      badge: "text-[#D97706]",
    };
  }
  return {
    box: "bg-[#F8FAFC] border-slate-200/80",
    badge: "text-slate-500",
  };
}

export default function MarketTab({ indices, macro }: MarketTabProps) {
  const [category, setCategory] = useState<TopCategory>("macro");
  const [macroSub, setMacroSub] = useState<MacroSubTab>("overview");
  const [selectedIndex, setSelectedIndex] = useState<IndexKey>("sp500");
  const [shockOpen, setShockOpen] = useState(false);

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

  const activeMap = macro?.macro_map?.[selectedIndex] || macro?.macro_map?.sp500 || null;
  const indicatorShocks = macro?.indicator_shocks || null;
  const marketShocks = macro?.market_shocks || null;
  const etfList = POPULAR_SYMBOLS.filter((s) => s.asset_type === "ETF");

  return (
    <div className="space-y-3 pb-6">
      {/* 상단 대분류 탭 (매크로 / 주식·지수 / ETF) */}
      <div className="bg-[#102C6B] px-3 pt-1 pb-0">
        <div className="grid grid-cols-3 gap-1">
          {[
            { key: "macro" as TopCategory, label: "매크로" },
            { key: "stock" as TopCategory, label: "주식 · 지수" },
            { key: "etf" as TopCategory, label: "ETF" },
          ].map((tab) => {
            const active = category === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setCategory(tab.key)}
                className={`py-2.5 text-xs font-bold rounded-t-xl transition ${
                  active
                    ? "bg-white text-[#102C6B]"
                    : "bg-white/10 text-blue-100 hover:bg-white/15"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 매크로 하위 서브탭 */}
      {category === "macro" && (
        <div className="bg-white border-b border-slate-200 px-2 -mt-3">
          <div className="grid grid-cols-4">
            {[
              { key: "overview" as MacroSubTab, label: "한눈에", Icon: LayoutGrid },
              { key: "hot" as MacroSubTab, label: "Hot지표", Icon: Flame },
              { key: "calendar" as MacroSubTab, label: "일정", Icon: CalendarDays },
              { key: "fomc" as MacroSubTab, label: "FOMC", Icon: Percent },
            ].map(({ key, label, Icon }) => {
              const active = macroSub === key;
              return (
                <button
                  key={key}
                  onClick={() => setMacroSub(key)}
                  className={`py-2.5 text-xs font-bold flex items-center justify-center gap-1 border-b-2 transition ${
                    active
                      ? "border-[#102C6B] text-[#102C6B]"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 업데이트 시각 바 */}
      {category === "macro" && macro?.updated_at && (
        <div className="px-4 pt-0.5 text-[11px] text-slate-500">
          {macro.updated_at}
        </div>
      )}

      <div className="px-4 space-y-3">
        {/* ================= 매크로 > 한눈에 ================= */}
        {category === "macro" && macroSub === "overview" && macro && (
          <>
            {/* 매크로 맵 카드 */}
            {activeMap ? (
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] font-extrabold text-slate-900">매크로 맵</h2>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {activeMap.as_of_label}
                  </span>
                </div>

                {/* 지수 전환 필 */}
                <div className="flex items-center gap-1.5">
                  {INDEX_TABS.map((t) => {
                    const active = selectedIndex === t.key;
                    const exists = Boolean(macro?.macro_map?.[t.key]);
                    return (
                      <button
                        key={t.key}
                        disabled={!exists}
                        onClick={() => setSelectedIndex(t.key)}
                        className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                          active
                            ? "bg-[#111E32] text-white border-[#111E32]"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        } ${!exists ? "opacity-40 cursor-not-allowed" : ""}`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {/* 세 모형으로 본 지금 위치 */}
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-xs font-bold text-slate-800">
                    세 모형으로 본 지금 위치:
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#111E32] text-white">
                    {activeMap.status_label}
                  </span>
                </div>

                {/* 5단계 시그마 구간 바 */}
                <div className="grid grid-cols-5 gap-1.5">
                  {SIGMA_BUCKETS.map((b) => {
                    const isActiveBucket = activeMap.bucket === b.idx;
                    const modelsHere = (activeMap.models || []).filter(
                      (m: any) => m.bucket === b.idx
                    );
                    return (
                      <div
                        key={b.idx}
                        className={`rounded-xl px-1 py-2 text-center border transition min-h-[68px] flex flex-col items-center justify-between ${
                          isActiveBucket
                            ? "bg-[#111E32] border-[#111E32] text-white shadow-sm"
                            : "bg-[#F8FAFC] border-slate-100 text-slate-700"
                        }`}
                      >
                        <div>
                          <div className="text-[11px] font-extrabold leading-tight">
                            {b.label}
                          </div>
                          <div
                            className={`text-[9px] mt-0.5 ${
                              isActiveBucket ? "text-slate-300" : "text-slate-400"
                            }`}
                          >
                            {b.range}
                          </div>
                        </div>

                        {modelsHere.length > 0 ? (
                          <div className="flex items-center justify-center gap-1 mt-1.5">
                            {modelsHere.map((m: any) => (
                              <span
                                key={m.key}
                                className={`w-4 h-4 rounded-full text-[9px] font-extrabold flex items-center justify-center ${
                                  isActiveBucket
                                    ? "bg-white text-[#111E32]"
                                    : "bg-[#111E32] text-white"
                                }`}
                              >
                                {m.short}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="h-4 mt-1.5" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* 범례 + 재추정 시각 */}
                <div className="space-y-0.5">
                  <p className="text-[10.5px] text-slate-400 leading-snug">
                    유=유동성 모형, 금=금리 모형, 이=이익 모형 위치. 칠한 칸 = 세 모형 평균(
                    {formatSignedSigma(activeMap.avg_sigma)}).
                  </p>
                  {macro.reestimated_at && (
                    <p className="text-[10.5px] text-slate-500">
                      ○ 최신 공개 지표 반영 · 재추정 {macro.reestimated_at}
                    </p>
                  )}
                </div>

                {/* 3모형 카드 */}
                <div className="grid grid-cols-3 gap-2">
                  {(activeMap.models || []).map((m: any) => (
                    <div
                      key={m.key}
                      className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2.5 text-center"
                    >
                      <div className="text-xs font-extrabold text-slate-800">{m.name}</div>
                      <div className="text-[9.5px] text-slate-400 mt-0.5 truncate">
                        {m.subtitle}
                      </div>
                      <div className="text-sm font-black text-slate-900 mt-1.5">
                        {formatSignedSigma(m.sigma)}
                      </div>
                      <div className="text-[11px] font-bold text-slate-800 mt-0.5">
                        적정 {Number(m.fair_value).toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        실제가 {formatSignedPct(m.diff_pct)}
                      </div>
                      <div className="text-[9.5px] text-slate-400 mt-0.5">{m.as_of}</div>
                    </div>
                  ))}
                </div>

                {/* σ 설명 박스 */}
                <div className="bg-[#F3F6FA] rounded-xl p-3 text-[11px] text-slate-600 leading-relaxed">
                  <span className="font-extrabold text-slate-800">σ(시그마)는?</span> 실제
                  지수가 그 모형이 계산한 적정 수준(균형)에서 평소 벗어나는 폭의 몇 배만큼
                  떨어져 있는지예요. -면 적정보다 싸고 +면 비싸요. ±1σ 안은 평소에도 늘 있는
                  차이라 중립, ±2σ를 넘으면 드문 수준이에요.
                </div>

                {/* 요약 해석 문장 */}
                <p className="text-xs text-slate-800 leading-relaxed">{activeMap.summary}</p>

                {/* 지표충격 요약 바 */}
                {indicatorShocks && (
                  <div className="border-t border-slate-100 pt-2.5">
                    <button
                      onClick={() => setShockOpen((v) => !v)}
                      className="w-full flex items-center justify-between text-left py-1 text-xs"
                    >
                      <span className="text-slate-700">
                        <span className="font-extrabold text-slate-900">지표충격</span> 진행 중{" "}
                        <span className="font-extrabold text-[#DC2626]">
                          {indicatorShocks.active_count}
                        </span>
                        {indicatorShocks.active_names?.length > 0
                          ? ` (${indicatorShocks.active_names.join(", ")})`
                          : ""}{" "}
                        · 꺼짐{" "}
                        <span className="font-bold text-slate-800">
                          {indicatorShocks.cooled_count}
                        </span>
                      </span>
                      <span className="text-[11px] text-slate-500 font-semibold flex items-center gap-0.5 shrink-0 ml-2">
                        자세히
                        {shockOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                    </button>

                    {shockOpen && (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {(indicatorShocks.items || []).map((it: any) => (
                          <div
                            key={it.key}
                            className={`rounded-xl p-2.5 border text-xs ${
                              it.state === "active"
                                ? "bg-rose-50/70 border-rose-200"
                                : it.state === "cooled"
                                ? "bg-amber-50/60 border-amber-200"
                                : "bg-[#F8FAFC] border-slate-100"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-800">{it.name}</span>
                              <span
                                className={`text-[10px] font-extrabold ${
                                  it.state === "active"
                                    ? "text-rose-600"
                                    : it.state === "cooled"
                                    ? "text-amber-600"
                                    : "text-slate-400"
                                }`}
                              >
                                {it.state_label}
                              </span>
                            </div>
                            <div className="text-sm font-extrabold text-slate-900 mt-1">
                              {it.value}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {it.change_3m} (z={it.z_score >= 0 ? "+" : ""}
                              {it.z_score})
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* 폴백: 매크로 맵 미로드 시 3축 방향성 카드 */
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
                <h2 className="text-sm font-bold text-slate-900 mb-1">매크로 3축 방향성</h2>
                <p className="text-[11px] text-slate-500 mb-3">
                  유동성 · 금리 · 이익 축별 현재 균형 상태
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(macro.axes || []).map((ax: any) => (
                    <div
                      key={ax.name}
                      className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-3 text-center"
                    >
                      <div className="text-xs font-bold text-slate-800">{ax.name}</div>
                      <div
                        className={`text-sm font-extrabold mt-1 ${
                          ax.status === "우호" ? "text-emerald-600" : "text-amber-600"
                        }`}
                      >
                        {ax.status === "우호" ? "▲ 우호" : "● 중립"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 시장충격 카드 */}
            {marketShocks && (
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] font-extrabold text-slate-900">시장충격</h2>
                  <span className="text-[11px] text-slate-400">
                    세 모형 밖의 산업·이벤트 충격
                  </span>
                </div>

                <p className="text-xs font-extrabold text-slate-900">
                  {marketShocks.headline}
                </p>

                {/* 산업·섹터 vs 지수 */}
                {marketShocks.sector?.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500">
                      산업 · 섹터 vs 지수
                    </div>
                    {marketShocks.sector.map((item: any) => {
                      const st = shockCardStyle(item.level);
                      return (
                        <div
                          key={item.title}
                          className={`rounded-xl p-3 border ${st.box}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-extrabold text-slate-900">
                              {item.title}
                            </div>
                            <span className={`text-xs font-extrabold shrink-0 ${st.badge}`}>
                              {item.badge}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-800 mt-1">
                            {item.main_line}
                          </div>
                          <div className="text-[10.5px] text-slate-500 mt-1">
                            {item.sub_line_1}
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            {item.sub_line_2}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 이벤트 */}
                {marketShocks.events?.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500">이벤트</div>
                    {marketShocks.events.map((item: any) => {
                      const st = shockCardStyle(item.level);
                      return (
                        <div
                          key={item.title}
                          className={`rounded-xl p-3 border ${st.box}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-extrabold text-slate-900">
                              {item.title}
                            </div>
                            <span className={`text-xs font-extrabold shrink-0 ${st.badge}`}>
                              {item.badge}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-800 mt-1">
                            {item.main_line}
                          </div>
                          <div className="text-[10.5px] text-slate-500 mt-1">
                            {item.sub_line_1}
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            {item.sub_line_2}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {/* 3모형 시계열 차트 (지수로 보기 / σ로 보기, 2년·3년·5년·전체) */}
            {activeMap?.models && (
              <MacroModelCharts
                models={activeMap.models}
                indexLabel={activeMap.label || "S&P500"}
              />
            )}
          </>
        )}

        {/* ================= 매크로 > Hot지표 ================= */}
        {category === "macro" && macroSub === "hot" && macro && (
          <>
            {macro.hot_indicators?.length > 0 && (
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
                <h2 className="text-sm font-bold text-slate-900 mb-3">
                  핵심 거시 · 신용 · 원자재 지표 (FRED / 선물)
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  {macro.hot_indicators.map((ind: any) => (
                    <div
                      key={ind.name}
                      className="rounded-xl p-3 border border-slate-100 bg-[#F8FAFC]"
                    >
                      <div className="text-[10px] text-slate-400">{ind.group}</div>
                      <div className="text-xs font-bold text-slate-800 mt-0.5 truncate">
                        {ind.name}
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 mt-1">
                        {ind.value}
                      </div>
                      <div className="text-[10.5px] text-slate-500 mt-0.5">{ind.sub}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 mb-3">실시간 주요 시장 지표</h2>
              <div className="grid grid-cols-2 gap-2">
                {(macro.key_indicators || []).map((ind: any) => (
                  <div
                    key={ind.name}
                    className={`rounded-xl p-3 border ${
                      ind.alert
                        ? "border-orange-300 bg-orange-50/40"
                        : "border-slate-100 bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="text-[10px] text-slate-400">{ind.group}</div>
                    <div className="text-xs font-bold text-slate-800 mt-0.5 truncate">
                      {ind.name}
                    </div>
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

        {/* ================= 매크로 > 일정 ================= */}
        {category === "macro" && macroSub === "calendar" && macro && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900">주요 미국 거시 · FOMC 일정</h2>
              <span className="text-[11px] text-slate-400">발표 예정일 기준</span>
            </div>
            <div className="divide-y divide-slate-100">
              {(macro.calendar || []).map((ev: any) => (
                <div
                  key={`${ev.date}-${ev.title}`}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                          ev.importance === "high"
                            ? "bg-[#102C6B] text-white"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {ev.category}
                      </span>
                      <span className="text-xs font-bold text-slate-900">{ev.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{ev.date}</div>
                  </div>
                  <span className="text-xs font-extrabold text-[#2557D6] shrink-0">
                    {ev.dday}
                  </span>
                </div>
              ))}
              {(!macro.calendar || macro.calendar.length === 0) && (
                <div className="py-6 text-center text-xs text-slate-400">
                  등록된 예정 일정이 없습니다.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= 매크로 > FOMC ================= */}
        {category === "macro" && macroSub === "fomc" && macro && (
          <>
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-bold text-slate-900">미국 기준금리 목표 범위</h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-[#2557D6]">
                  FOMC
                </span>
              </div>
              <div className="text-2xl font-extrabold text-[#16377E] mb-1">
                {macro.fomc.target_range}
              </div>
              {macro.fomc.next_meeting && (
                <div className="text-[11px] text-slate-500 mb-3">
                  다음 FOMC 예정일: <span className="font-bold">{macro.fomc.next_meeting}</span>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#F2F5FA] rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">실효 연방기금</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">
                    {macro.fomc.effective_rate}
                  </div>
                </div>
                <div className="bg-[#F2F5FA] rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">미국채 2년</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">{macro.fomc.us2y}</div>
                </div>
                <div className="bg-[#F2F5FA] rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">미국채 10년</div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">
                    {macro.fomc.us10y}
                  </div>
                </div>
              </div>
              {(macro.fomc.real10y || macro.fomc.spread_10_2) && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2.5">
                    <div className="text-[10px] text-slate-500">실질 10년물 (TIPS)</div>
                    <div className="text-xs font-bold text-slate-900 mt-0.5">
                      {macro.fomc.real10y || "-"}
                    </div>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2.5">
                    <div className="text-[10px] text-slate-500">장단기 금리차 (10Y-2Y)</div>
                    <div className="text-xs font-bold text-slate-900 mt-0.5">
                      {macro.fomc.spread_10_2 || "-"}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 매크로 3축 방향성 */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 mb-1">매크로 3축 방향성</h2>
              <p className="text-[11px] text-slate-500 mb-3">
                유동성 · 금리 · 이익 축별 현재 균형 상태
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(macro.axes || []).map((ax: any) => (
                  <div
                    key={ax.name}
                    className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-3 text-center"
                  >
                    <div className="text-xs font-bold text-slate-800">{ax.name}</div>
                    <div
                      className={`text-sm font-extrabold mt-1 ${
                        ax.status === "우호"
                          ? "text-emerald-600"
                          : ax.status === "경계"
                          ? "text-rose-600"
                          : "text-amber-600"
                      }`}
                    >
                      {ax.status === "우호"
                        ? "▲ 우호"
                        : ax.status === "경계"
                        ? "▼ 경계"
                        : "● 중립"}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                      {formatSignedSigma(ax.sigma)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ================= 주식 · 지수 ================= */}
        {category === "stock" && (
          <>
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 mb-2">
                국내 · 미국 주식/ETF 시세 조회
              </h2>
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

        {/* ================= ETF ================= */}
        {category === "etf" && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">주요 국내 · 미국 ETF 빠른 조회</h2>
              <span className="text-[11px] text-slate-400">터치하여 실시간 시세 확인</span>
            </div>

            {quote && (
              <div className="p-3.5 rounded-xl bg-[#F2F5FA] flex items-center justify-between">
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

            <div className="divide-y divide-slate-100">
              {etfList.map((item) => (
                <button
                  key={item.ticker}
                  onClick={() => fetchQuote(item.ticker, item.name)}
                  className="w-full py-2.5 flex items-center justify-between text-xs hover:bg-slate-50 text-left"
                >
                  <div>
                    <div className="font-bold text-slate-900">{item.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {item.ticker} · {item.market === "US" ? "미국" : "국내"} · {item.sector}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
