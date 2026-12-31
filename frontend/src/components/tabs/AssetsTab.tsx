"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Camera,
  SlidersHorizontal,
  Plus,
  Trash2,
  Calculator,
  ShieldAlert,
  AlertTriangle,
  Info,
  CheckCircle2,
} from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis } from "recharts";
import { formatKRW, formatPrice, formatPct, trendColor } from "@/lib/format";
import { api } from "@/lib/api";
import { evaluatePensionRules } from "@/lib/pension-rules";
import { MultiReturnChart } from "@/components/StockChartCard";
import StrategyPerformanceCard from "@/components/StrategyPerformanceCard";

interface AssetsTabProps {
  summary: any;
  selectedAccountId: number | null;
  onSelectAccountId: (id: number | null) => void;
  onOpenEdit: () => void;
  onOpenOcr: () => void;
  onReload: () => void;
  onSelectWaterDown: (holding: any) => void;
}

const DONUT_COLORS = ["#2557D6", "#0D9488", "#6366F1", "#F59E0B", "#EC4899", "#94A3B8"];

export default function AssetsTab({
  summary,
  selectedAccountId,
  onSelectAccountId,
  onOpenEdit,
  onOpenOcr,
  onReload,
  onSelectWaterDown,
}: AssetsTabProps) {
  const [expandedAcc, setExpandedAcc] = useState<Record<number, boolean>>({});
  const [expandedMerged, setExpandedMerged] = useState<Record<string, boolean>>({});
  const [analysisView, setAnalysisView] = useState<"weight" | "sector">("weight");
  const [showAllHoldings, setShowAllHoldings] = useState(false);
  const [showPensionDetail, setShowPensionDetail] = useState(true);
  const [selectedDivMonth, setSelectedDivMonth] = useState<number>(new Date().getMonth() + 1);
  const [simRatePct, setSimRatePct] = useState<number>(6);

  if (!summary) return null;

  const accounts = summary.accounts || [];
  const otherAssets = summary.other_assets || [];
  const allocation = summary.asset_allocation || [];
  const pa = summary.portfolio_analysis || {};
  const mergedHoldings = pa.holdings || [];
  const div = summary.dividend_summary || {};
  const proj = summary.projection || {};
  const pensionCheck = evaluatePensionRules({
    accounts,
    currentAge: proj.current_age,
  });

  const toggleAcc = (id: number) =>
    setExpandedAcc((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleDeleteHolding = async (id: number, name: string) => {
    if (!confirm(`'${name}' 종목을 삭제할까요?`)) return;
    await api.deleteHolding(id);
    onReload();
  };

  const handleDeleteOther = async (id: number, name: string) => {
    if (!confirm(`'${name}' 항목을 삭제할까요?`)) return;
    await api.deleteOtherAsset(id);
    onReload();
  };

  const handleQuickFamilyAccount = async (owner: "자녀" | "배우자") => {
    const existingCount = accounts.filter((a: any) => a.owner === owner).length;
    const defaultName = `${owner} 계좌 ${existingCount + 1}`;
    await api.createAccount({
      name: defaultName,
      broker: "미래에셋증권",
      category: "직투",
      owner,
    });
    onReload();
  };

  // 도넛 차트용 상위 5개 + 기타
  const top5 = mergedHoldings.slice(0, 5);
  const restVal = mergedHoldings.slice(5).reduce((s: number, h: any) => s + h.total_value_krw, 0);
  const holdingDonutData = [
    ...top5.map((h: any, i: number) => ({
      name: h.name,
      value: h.total_value_krw,
      color: DONUT_COLORS[i % DONUT_COLORS.length],
    })),
    ...(restVal > 0 ? [{ name: "기타", value: restVal, color: "#CBD5E1" }] : []),
  ];

  const displayedHoldings = showAllHoldings ? mergedHoldings : mergedHoldings.slice(0, 5);

  return (
    <div className="space-y-3 pb-6">
      {/* 상단 네이비 순자산 히어로 (IMG_2286 스타일) */}
      <section className="bg-gradient-to-b from-[#102C6B] to-[#16377E] text-white px-4 pt-4 pb-5">
        <div className="text-xs text-blue-200">{summary.user_name}님 순자산</div>
        <div className="text-2xl font-extrabold tracking-tight mt-1">
          {formatKRW(summary.net_worth_krw || 0)}
        </div>

        <div className="flex gap-2 mt-3">
          <button
            onClick={onOpenOcr}
            className="flex items-center gap-1.5 bg-[#2557D6] hover:bg-[#3B6CE6] text-white text-xs font-semibold px-3.5 py-2 rounded-full transition shadow-sm"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>캡처로 업데이트</span>
          </button>
          <button
            onClick={onOpenEdit}
            className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white text-xs font-semibold px-3.5 py-2 rounded-full transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>자산 수정</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 mt-4">
          <div className="bg-white/10 rounded-xl px-3 py-2">
            <div className="text-[11px] text-blue-200">가진 것 (총자산)</div>
            <div className="text-sm font-bold mt-0.5">{formatKRW(summary.gross_assets_krw || 0)}</div>
          </div>
          <div className="bg-white/10 rounded-xl px-3 py-2">
            <div className="text-[11px] text-blue-200">갚을 것 (총부채)</div>
            <div className="text-sm font-bold mt-0.5 text-red-200">
              {formatKRW(summary.total_debt_krw || 0)}
            </div>
          </div>
        </div>
      </section>

      <div className="px-4 space-y-3">
        {/* 자산 구성 도넛 차트 */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-bold text-slate-900">자산 구성</h2>
            <span className="text-[11px] text-slate-400">환율 {summary.usd_krw?.toLocaleString()}원</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="w-28 h-28 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={allocation}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={30}
                    outerRadius={50}
                    paddingAngle={2}
                  >
                    {allocation.map((entry: any, idx: number) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: any) => formatKRW(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 space-y-2">
              {allocation.map((a: any) => (
                <div key={a.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: a.color }} />
                    <span className="font-semibold text-slate-700">{a.name}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 mr-1.5">{formatKRW(a.value, true)}</span>
                    <span className="text-slate-400">{a.pct}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 우리 집 자산 & 계좌 목록 (IMG_2287 스타일) */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">
              내 계좌 · 자산 {accounts.length + otherAssets.length}개
            </h2>
            <button
              onClick={onOpenEdit}
              className="text-xs font-semibold text-[#2557D6] flex items-center gap-0.5"
            >
              <Plus className="w-3.5 h-3.5" /> 추가
            </button>
          </div>

          <div className="space-y-2">
            {accounts.map((acc: any) => {
              const isOpen = !!expandedAcc[acc.id];
              return (
                <div key={acc.id} className="bg-[#F8FAFC] rounded-xl border border-slate-100 overflow-hidden">
                  <button
                    onClick={() => toggleAcc(acc.id)}
                    className="w-full p-3 flex items-center justify-between text-left hover:bg-slate-100/70 transition"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900">{acc.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500">
                          {acc.broker} · {acc.category}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {acc.holdings_count}종목 · 수익률{" "}
                        <span className={`font-semibold ${trendColor(acc.return_pct)}`}>
                          {formatPct(acc.return_pct)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-slate-900">
                        {formatKRW(acc.total_value_krw, true)}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-slate-200/70 bg-white px-3 py-2 divide-y divide-slate-100">
                      {acc.holdings.length === 0 ? (
                        <div className="py-2 text-xs text-slate-400 text-center">
                          등록된 종목이 없습니다.
                        </div>
                      ) : (
                        acc.holdings.map((h: any) => (
                          <div key={h.id} className="py-2 flex items-center justify-between text-xs">
                            <div>
                              <div className="font-bold text-slate-800">{h.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {h.quantity.toLocaleString()}주 · 평단 {formatPrice(h.avg_price, h.currency)} →{" "}
                                {formatPrice(h.current_price, h.currency)}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="text-right">
                                <div className="font-bold text-slate-900">
                                  {formatKRW(h.value_krw, true)}
                                </div>
                                <div className={`font-semibold ${trendColor(h.return_pct)}`}>
                                  {formatPct(h.return_pct)}
                                </div>
                              </div>
                              <button
                                onClick={() => onSelectWaterDown(h)}
                                title="물타기/평단가 계산"
                                className="p-1.5 rounded-lg bg-blue-50 text-[#2557D6] hover:bg-blue-100"
                              >
                                <Calculator className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteHolding(h.id, h.name)}
                                title="삭제"
                                className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* 부동산·예금·대출 등 기타 자산 */}
            {otherAssets.map((o: any) => (
              <div
                key={o.id}
                className="p-3 rounded-xl border border-slate-100 bg-white flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900">{o.name}</div>
                  <div className="text-[11px] text-slate-500">{o.subtitle || o.category}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-sm font-bold ${
                      o.category === "LOAN" ? "text-[#DC2626]" : "text-slate-900"
                    }`}
                  >
                    {o.category === "LOAN" ? "-" : ""}
                    {formatKRW(o.amount_krw, true)}
                  </span>
                  <button
                    onClick={() => handleDeleteOther(o.id, o.name)}
                    className="p-1 text-slate-300 hover:text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {/* 가족 계좌 빠른 추가 */}
            <div className="pt-2 border-t border-slate-100">
              <div className="text-[11px] text-slate-500 mb-2">
                가족 계좌 · 자녀·배우자 계좌도 함께 볼 수 있어요
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleQuickFamilyAccount("자녀")}
                  className="py-2 rounded-xl border border-dashed border-slate-300 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:border-blue-300 hover:text-[#2557D6] transition"
                >
                  + 자녀 계좌 넣기
                </button>
                <button
                  onClick={() => handleQuickFamilyAccount("배우자")}
                  className="py-2 rounded-xl border border-dashed border-slate-300 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:border-blue-300 hover:text-[#2557D6] transition"
                >
                  + 배우자 계좌 넣기
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 내 포트 분석 (IMG_2289 ~ 2290 스타일) */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-sm font-bold text-slate-900">내 포트 분석</h2>
            <span className="text-xs font-bold text-[#16377E]">
              {formatKRW(pa.total_value_krw || 0, true)}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mb-3">
            {pa.account_count || 0}개 계좌 · {pa.holding_count || 0}종목 · 총 평가손익{" "}
            <span className={`font-bold ${trendColor(pa.total_profit_krw || 0)}`}>
              {formatKRW(pa.total_profit_krw || 0, true)} ({formatPct(pa.total_return_pct || 0)})
            </span>
          </div>

          {/* 계좌 필터 칩 */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-3">
            <button
              onClick={() => onSelectAccountId(null)}
              className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 transition ${
                selectedAccountId === null
                  ? "bg-[#16377E] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              전체
            </button>
            {accounts.map((a: any) => (
              <button
                key={a.id}
                onClick={() => onSelectAccountId(a.id)}
                className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 transition ${
                  selectedAccountId === a.id
                    ? "bg-[#16377E] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {a.name}
              </button>
            ))}
          </div>

          {/* 세그먼트 토글: 종목 비중 / 종목 분류 */}
          <div className="grid grid-cols-2 bg-[#F2F5FA] p-1 rounded-xl mb-4">
            <button
              onClick={() => setAnalysisView("weight")}
              className={`py-1.5 text-xs font-bold rounded-lg transition ${
                analysisView === "weight" ? "bg-white text-[#16377E] shadow-sm" : "text-slate-500"
              }`}
            >
              종목 비중
            </button>
            <button
              onClick={() => setAnalysisView("sector")}
              className={`py-1.5 text-xs font-bold rounded-lg transition ${
                analysisView === "sector" ? "bg-white text-[#16377E] shadow-sm" : "text-slate-500"
              }`}
            >
              섹터 · 시장 분류
            </button>
          </div>

          {analysisView === "weight" ? (
            <>
              {holdingDonutData.length > 0 && (
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-28 h-28 shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={holdingDonutData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={28}
                          outerRadius={48}
                          paddingAngle={2}
                        >
                          {holdingDonutData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v: any) => formatKRW(Number(v))} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex-1">
                    <div className="text-[11px] text-slate-500">주식·ETF 전체 1위</div>
                    <div className="text-xl font-extrabold text-[#16377E]">
                      {mergedHoldings[0]?.weight_pct || 0}%
                    </div>
                    <div className="text-xs font-bold text-slate-800 truncate">
                      {mergedHoldings[0]?.name}
                    </div>
                  </div>
                </div>
              )}

              <div className="divide-y divide-slate-100">
                {displayedHoldings.map((m: any, idx: number) => {
                  const isExp = !!expandedMerged[m.ticker];
                  return (
                    <div key={m.ticker} className="py-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {m.name}
                              </span>
                              {m.asset_type === "ETF" && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-50 text-[#2557D6] font-semibold">
                                  ETF
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className={`text-[11px] font-semibold ${trendColor(m.return_pct)}`}>
                                {formatPct(m.return_pct)}
                              </span>
                              {m.account_count > 1 && (
                                <button
                                  onClick={() =>
                                    setExpandedMerged((p) => ({ ...p, [m.ticker]: !p[m.ticker] }))
                                  }
                                  className="text-[11px] text-slate-400 hover:text-[#2557D6]"
                                >
                                  계좌 {m.account_count}개 합산 {isExp ? "▴" : "▾"}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 ml-2">
                          <div className="text-xs font-bold text-slate-900">{m.weight_pct}%</div>
                          <div className="text-[11px] text-slate-500">
                            {formatKRW(m.total_value_krw, true)}
                          </div>
                        </div>
                      </div>

                      {isExp && (
                        <div className="mt-2 ml-4 pl-2 border-l-2 border-blue-100 space-y-1">
                          {m.accounts.map((a: any) => (
                            <div
                              key={a.holding_id}
                              className="flex justify-between text-[11px] text-slate-600"
                            >
                              <span>
                                {a.account_name} ({a.quantity}주)
                              </span>
                              <span className="font-semibold">{formatKRW(a.value_krw, true)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {mergedHoldings.length > 5 && (
                <button
                  onClick={() => setShowAllHoldings((v) => !v)}
                  className="w-full mt-2 py-2 text-xs font-semibold text-slate-500 bg-slate-50 rounded-xl hover:bg-slate-100"
                >
                  {showAllHoldings
                    ? "접기 ▴"
                    : `나머지 ${mergedHoldings.length - 5}개 더 보기 ▾`}
                </button>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">국가 · 자산 유형</div>
                <div className="grid grid-cols-2 gap-2">
                  {(pa.by_market || []).map((x: any) => (
                    <div key={x.name} className="bg-[#F2F5FA] rounded-xl p-2.5 flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">{x.name}</span>
                      <span className="font-bold text-[#16377E]">{x.pct}%</span>
                    </div>
                  ))}
                  {(pa.by_type || []).map((x: any) => (
                    <div key={x.name} className="bg-[#F2F5FA] rounded-xl p-2.5 flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">{x.name}</span>
                      <span className="font-bold text-[#0D9488]">{x.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">섹터별 비중</div>
                <div className="space-y-2">
                  {(pa.by_sector || []).map((s: any) => (
                    <div key={s.name}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-700">{s.name}</span>
                        <span className="text-slate-600">
                          {formatKRW(s.value_krw, true)} ({s.pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#2557D6] rounded-full"
                          style={{ width: `${Math.min(100, s.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 연금 계좌 규칙 점검 카드 */}
        {pensionCheck.hasPensionAccounts && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
            <button
              type="button"
              onClick={() => setShowPensionDetail((v) => !v)}
              className="w-full flex items-center justify-between text-left"
            >
              <div>
                <h2 className="text-sm font-bold text-slate-900">연금 계좌 규칙 점검</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  IRP·DC 위험자산 70% 한도 및 편입 제한 상품 자동 점검
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {pensionCheck.count.red > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">
                    위반 {pensionCheck.count.red}
                  </span>
                )}
                {pensionCheck.count.yellow > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                    확인 {pensionCheck.count.yellow}
                  </span>
                )}
                {pensionCheck.count.red === 0 && pensionCheck.count.yellow === 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                    정상
                  </span>
                )}
                {showPensionDetail ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {showPensionDetail && (
              <div className="mt-3 space-y-3">
                {/* 연금 계좌별 위험자산 비중 바 */}
                <div className="space-y-2">
                  {pensionCheck.accounts.map((rep) => (
                    <div key={rep.accountId} className="bg-[#F8FAFC] rounded-xl p-2.5 border border-slate-100">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-bold text-slate-800">
                          {rep.accountName}{" "}
                          <span className="font-normal text-slate-400">({rep.category})</span>
                        </span>
                        <span
                          className={`font-bold ${
                            rep.subjectTo70Rule && rep.riskRatioPct > 70
                              ? "text-red-600"
                              : rep.subjectTo70Rule && rep.riskRatioPct >= 65
                              ? "text-amber-600"
                              : "text-[#16377E]"
                          }`}
                        >
                          위험자산 {rep.riskRatioPct}%
                          {rep.subjectTo70Rule ? " / 70%" : ""}
                        </span>
                      </div>
                      <div className="relative w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            rep.subjectTo70Rule && rep.riskRatioPct > 70
                              ? "bg-red-500"
                              : rep.subjectTo70Rule && rep.riskRatioPct >= 65
                              ? "bg-amber-500"
                              : "bg-[#2557D6]"
                          }`}
                          style={{ width: `${Math.min(100, rep.riskRatioPct)}%` }}
                        />
                        {rep.subjectTo70Rule && (
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-slate-900/60"
                            style={{ left: "70%" }}
                            title="위험자산 70% 한도"
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 점검 항목 목록 */}
                <div className="space-y-1.5">
                  {pensionCheck.findings.length === 0 ? (
                    <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 rounded-xl p-2.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>모든 연금 계좌가 규칙 기준을 충족하고 있습니다.</span>
                    </div>
                  ) : (
                    pensionCheck.findings.map((f, idx) => {
                      const style =
                        f.severity === "red"
                          ? "bg-red-50 text-red-800 border-red-100"
                          : f.severity === "yellow"
                          ? "bg-amber-50 text-amber-900 border-amber-100"
                          : "bg-blue-50 text-blue-900 border-blue-100";
                      const Icon =
                        f.severity === "red"
                          ? ShieldAlert
                          : f.severity === "yellow"
                          ? AlertTriangle
                          : Info;
                      return (
                        <div
                          key={`${f.code}-${idx}`}
                          className={`rounded-xl p-2.5 border text-xs flex items-start gap-2 ${style}`}
                        >
                          <Icon className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold">{f.title}</div>
                            <div className="text-[11px] opacity-90 mt-0.5">{f.detail}</div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 예상 배당·분배금 (1~12월 막대 차트 포함) & 이대로 모으면 (4%/6%/8% 전환) */}
        <div className="grid grid-cols-1 gap-3">
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-500">예상 배당 · 분배금</div>
              <div className="text-lg font-extrabold text-[#0D9488] mt-1">
                월 평균 약 {formatKRW(div.monthly_krw || 0)}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                연 약 {formatKRW(div.annual_krw || 0)} · 세후 월 약{" "}
                {formatKRW(div.after_tax_monthly_krw || 0)} · 금융자산 연 {div.yield_on_financial_pct || 0}%
              </div>
            </div>

            {Array.isArray(div.monthly) && div.monthly.length > 0 && (
              <>
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={div.monthly}>
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis hide />
                      <Tooltip formatter={(v: any) => formatKRW(Number(v))} />
                      <Bar
                        dataKey="total_krw"
                        radius={[5, 5, 0, 0]}
                        onClick={(d: any) => {
                          if (d?.month) setSelectedDivMonth(d.month);
                        }}
                      >
                        {div.monthly.map((entry: any) => (
                          <Cell
                            key={entry.month}
                            cursor="pointer"
                            fill={entry.month === selectedDivMonth ? "#0D9488" : "#99F6E4"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {(() => {
                  const md = div.monthly.find((x: any) => x.month === selectedDivMonth);
                  if (!md) return null;
                  return (
                    <div className="border-t border-slate-100 pt-2.5">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold text-slate-500">
                          {md.month}월 예상 배당 · 분배금 (세전)
                        </span>
                        <span className="text-xs font-extrabold text-[#0D9488]">
                          {formatKRW(md.total_krw)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {(md.breakdown || []).slice(0, 5).map((b: any) => (
                          <div key={b.ticker} className="flex justify-between text-[11px]">
                            <span className="text-slate-600 truncate">{b.name}</span>
                            <span className="font-bold text-slate-900 shrink-0 ml-2">
                              {formatKRW(b.amount_krw)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
          </div>

          {(() => {
            const years = Math.max(1, Number(proj.years || 10));
            const annualSave = Number(proj.annual_saving_krw || 0);
            const otherCash = otherAssets
              .filter((o: any) => o.category === "CASH")
              .reduce((s: number, o: any) => s + Number(o.amount_krw || 0), 0);
            const baseFin =
              Number(summary.securities_total_krw || 0) +
              Number(summary.pension_total_krw || 0) +
              otherCash;
            const r = simRatePct / 100;
            let simProjected = baseFin;
            for (let i = 0; i < years; i++) simProjected = (simProjected + annualSave) * (1 + r);

            return (
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-slate-500">이대로 모으면</div>
                  <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                    {[4, 6, 8].map((rate) => (
                      <button
                        key={rate}
                        onClick={() => setSimRatePct(rate)}
                        className={`px-2.5 py-0.5 text-[11px] font-bold rounded-md transition ${
                          simRatePct === rate
                            ? "bg-[#16377E] text-white shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                  </div>
                </div>
                <div className="text-lg font-extrabold text-[#16377E]">
                  {proj.target_age}세에 약 {formatKRW(Math.round(simProjected))}
                </div>
                <div className="text-xs text-slate-500">
                  매년 {formatKRW(annualSave)} 저축 · 연 수익률 {simRatePct}% 가정 ({years}년 복리)
                </div>
              </div>
            );
          })()}

          {/* 내 실제 보유 자산 통합 성과 추이 (vs 코스피 · 나스닥) */}
          {mergedHoldings.length > 0 && (
            <StrategyPerformanceCard
              actualHoldings={mergedHoldings}
              usdKrw={summary.usd_krw || 1335}
              showTierHeader={false}
              showRules={false}
              defaultBasis="actual"
              title="내 보유 자산 성과 추이 (vs 코스피 · 나스닥)"
            />
          )}

          {/* 보유 상위 종목 최근 가격 흐름 곡선 */}
          {mergedHoldings.length > 0 && (
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">보유 핵심 종목 최근 가격 흐름</h2>
                <span className="text-[10.5px] text-slate-400">상위 {Math.min(5, mergedHoldings.length)}종목 · 기간별</span>
              </div>
              <MultiReturnChart
                items={mergedHoldings.slice(0, 5).map((h: any) => ({
                  ticker: h.ticker,
                  name: h.name,
                }))}
              />
            </div>
          )}

          {/* 계좌별 수익률 성과 비교 (참고용) */}
          {accounts.length > 0 && (
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-sm font-bold text-slate-900">계좌별 누적 수익률 흐름</h2>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                  전체 평균 {formatPct(pa.total_return_pct || 0)} 대비
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mb-3">
                계좌를 누르면 위 포트 분석이 해당 계좌 기준으로 필터링됩니다.
              </p>
              <div className="divide-y divide-slate-100">
                {accounts.map((acc: any) => {
                  const avgRet = Number(pa.total_return_pct || 0);
                  const accRet = Number(acc.return_pct || 0);
                  const diff = Math.round((accRet - avgRet) * 10) / 10;
                  const ahead = diff >= 0;
                  return (
                    <button
                      key={acc.id}
                      onClick={() => onSelectAccountId(selectedAccountId === acc.id ? null : acc.id)}
                      className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 rounded-lg px-1"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900">{acc.name}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                              ahead
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {ahead ? "평균 이상" : "점검 참고"}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          수익률 {formatPct(accRet)} · 평가 {formatKRW(acc.total_value_krw, true)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] text-slate-400">평균 대비</div>
                        <div
                          className={`text-xs font-extrabold ${
                            ahead ? "text-[#DC2626]" : "text-[#2563EB]"
                          }`}
                        >
                          {diff >= 0 ? "+" : ""}
                          {diff.toFixed(1)}%p
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
