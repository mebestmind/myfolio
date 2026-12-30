"use client";

import { useState, useEffect, useCallback } from "react";
import { TrendingUp, Coins, Plus, Pencil, Trash2 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { api } from "@/lib/api";
import { formatKRW, formatPct, formatPrice, trendColor } from "@/lib/format";
import StrategyTargetModal from "../modals/StrategyTargetModal";

interface StrategyTabProps {
  strategies: any[];
  onReload: () => void;
}

export default function StrategyTab({ strategies, onReload }: StrategyTabProps) {
  const [selectedKind, setSelectedKind] = useState<"GROWTH" | "DIVIDEND">("GROWTH");
  const [investmentMan, setInvestmentMan] = useState<number>(5000);
  const [divCalc, setDivCalc] = useState<any>(null);
  const [selectedMonth, setSelectedMonth] = useState<number>(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<any | null>(null);

  const loadDivCalc = useCallback(() => {
    api
      .getDividendCalc(investmentMan * 10_000)
      .then(setDivCalc)
      .catch(() => {});
  }, [investmentMan]);

  useEffect(() => {
    loadDivCalc();
  }, [loadDivCalc, strategies]);

  const growthPort = strategies.find((s) => s.kind === "GROWTH");
  const divPort = strategies.find((s) => s.kind === "DIVIDEND");
  const activePort = selectedKind === "GROWTH" ? growthPort : divPort;
  const activeMonthData = divCalc?.monthly?.find((m: any) => m.month === selectedMonth);

  const totalWeight = (activePort?.targets || []).reduce(
    (sum: number, t: any) => sum + Number(t.target_weight || 0),
    0
  );

  const openAdd = () => {
    setEditingTarget(null);
    setModalOpen(true);
  };

  const openEdit = (target: any) => {
    setEditingTarget(target);
    setModalOpen(true);
  };

  const handleDelete = async (target: any) => {
    if (!confirm(`'${target.name}' 종목을 전략 포트폴리오에서 삭제할까요?`)) return;
    await api.deleteStrategyTarget(target.id);
    onReload();
  };

  return (
    <div className="space-y-3 pb-6">
      {/* 네이비 상단 헤더 */}
      <section className="bg-gradient-to-b from-[#102C6B] to-[#16377E] text-white px-4 pt-4 pb-5">
        <h1 className="text-base font-bold">목적에 맞는 내 전략 포트</h1>
        <p className="text-xs text-blue-200 mt-0.5">
          종목·목표 비중·배당률을 자유롭게 추가·수정해 나만의 포트폴리오를 관리하세요.
        </p>

        <div className="grid grid-cols-2 gap-2 mt-4">
          <button
            onClick={() => setSelectedKind("GROWTH")}
            className={`p-3 rounded-2xl text-left transition ${
              selectedKind === "GROWTH"
                ? "bg-white text-slate-900 shadow"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <TrendingUp className="w-4 h-4 text-[#2557D6]" />
              <span>장기성장</span>
            </div>
            <div
              className={`text-lg font-extrabold mt-1 ${
                selectedKind === "GROWTH"
                  ? trendColor(growthPort?.weighted_return_pct || 0)
                  : "text-white"
              }`}
            >
              {formatPct(growthPort?.weighted_return_pct || 0)}
            </div>
            <div
              className={`text-[11px] ${
                selectedKind === "GROWTH" ? "text-slate-500" : "text-blue-200"
              }`}
            >
              {growthPort?.targets?.length || 0}종목 목표 비중
            </div>
          </button>

          <button
            onClick={() => setSelectedKind("DIVIDEND")}
            className={`p-3 rounded-2xl text-left transition ${
              selectedKind === "DIVIDEND"
                ? "bg-white text-slate-900 shadow"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Coins className="w-4 h-4 text-[#0D9488]" />
              <span>현금배당</span>
            </div>
            <div
              className={`text-lg font-extrabold mt-1 ${
                selectedKind === "DIVIDEND" ? "text-[#0D9488]" : "text-[#2DD4BF]"
              }`}
            >
              연 {divPort?.expected_dividend_yield_pct || 0}%
            </div>
            <div
              className={`text-[11px] ${
                selectedKind === "DIVIDEND" ? "text-slate-500" : "text-blue-200"
              }`}
            >
              {divPort?.targets?.length || 0}종목 · 배당 계산기
            </div>
          </button>
        </div>
      </section>

      <div className="px-4 space-y-3">
        {selectedKind === "GROWTH" && growthPort && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">장기성장 목표 구성</h2>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      Math.round(totalWeight) === 100
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    합계 {totalWeight.toFixed(1)}%
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">{growthPort.description}</p>
              </div>
              <button
                onClick={openAdd}
                className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-xl bg-blue-50 text-[#2557D6] hover:bg-blue-100 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> 종목 추가
              </button>
            </div>

            {/* 비중 스택드 바 */}
            {growthPort.targets.length > 0 && (
              <div className="w-full h-3 rounded-full overflow-hidden flex mb-4 bg-slate-100">
                {growthPort.targets.map((t: any, i: number) => {
                  const colors = ["#16377E", "#2557D6", "#3B82F6", "#0D9488", "#6366F1", "#F59E0B"];
                  const pct = totalWeight > 0 ? (t.target_weight / totalWeight) * 100 : 0;
                  return (
                    <div
                      key={t.id}
                      style={{ width: `${pct}%`, backgroundColor: colors[i % colors.length] }}
                      title={`${t.name} ${t.target_weight}%`}
                    />
                  );
                })}
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {growthPort.targets.map((t: any) => (
                <div key={t.id} className="py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                        {t.group_name}
                      </span>
                      <span className="text-sm font-bold text-slate-900 truncate">{t.name}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">{t.thesis || t.ticker}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-bold text-[#16377E]">목표 {t.target_weight}%</div>
                      <div className={`text-xs font-bold mt-0.5 ${trendColor(t.return_pct)}`}>
                        {formatPct(t.return_pct)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        현재 {formatPrice(t.current_price, t.market === "US" ? "USD" : "KRW")}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => openEdit(t)}
                        title="수정"
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-[#2557D6]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(t)}
                        title="삭제"
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-400 hover:bg-red-50 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {selectedKind === "DIVIDEND" && divPort && (
          <>
            {/* 구성 종목 */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">현금배당 구성 종목</h2>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      Math.round(totalWeight) === 100
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    합계 {totalWeight.toFixed(1)}%
                  </span>
                </div>
                <button
                  onClick={openAdd}
                  className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-xl bg-teal-50 text-[#0D9488] hover:bg-teal-100 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> 종목 추가
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {divPort.targets.map((t: any) => (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 truncate">{t.name}</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-50 text-[#0D9488] shrink-0">
                          비중 {t.target_weight}%
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">{t.thesis || t.ticker}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-bold text-[#0D9488]">연 {t.dividend_yield}%</div>
                        <div className="text-[11px] text-slate-400">
                          월 약 {(t.dividend_yield / 12).toFixed(1)}%
                        </div>
                      </div>
                      <div className="flex flex-col gap-1">
                        <button
                          onClick={() => openEdit(t)}
                          title="수정"
                          className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-[#2557D6]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(t)}
                          title="삭제"
                          className="p-1.5 rounded-lg bg-slate-100 text-slate-400 hover:bg-red-50 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 배당 계산기 */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900">배당 계산기 · 달마다 받는 분배금</h2>
                <span className="text-[11px] text-slate-400">세전 기준</span>
              </div>

              <div className="flex items-center gap-2 mb-2">
                <input
                  type="number"
                  value={investmentMan}
                  onChange={(e) => setInvestmentMan(Math.max(100, Number(e.target.value) || 0))}
                  className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-right"
                />
                <span className="text-sm font-semibold text-slate-600 shrink-0">만 원</span>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-4">
                {[
                  { label: "1천만", val: 1000 },
                  { label: "5천만", val: 5000 },
                  { label: "1억", val: 10000 },
                ].map((p) => (
                  <button
                    key={p.val}
                    onClick={() => setInvestmentMan(p.val)}
                    className={`py-1.5 rounded-xl text-xs font-bold transition ${
                      investmentMan === p.val
                        ? "bg-[#2557D6] text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {divCalc && (
                <>
                  <div className="bg-[#F2F5FA] rounded-2xl p-3.5 mb-4">
                    <div className="text-lg font-extrabold text-[#16377E]">
                      월 평균 약 {formatKRW(divCalc.monthly_avg_krw)}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      연 {formatKRW(divCalc.annual_krw)} · 세후 월 평균 약{" "}
                      <span className="font-bold text-[#0D9488]">
                        {formatKRW(divCalc.after_tax_monthly_krw)}
                      </span>
                    </div>
                  </div>

                  <div className="h-44 w-full mb-3">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={divCalc.monthly}>
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                        <YAxis hide />
                        <Tooltip formatter={(v: any) => formatKRW(Number(v))} />
                        <Bar
                          dataKey="total_krw"
                          radius={[6, 6, 0, 0]}
                          onClick={(data: any) => {
                            if (data?.month) setSelectedMonth(data.month);
                          }}
                        >
                          {divCalc.monthly.map((entry: any) => (
                            <Cell
                              key={entry.month}
                              cursor="pointer"
                              fill={entry.month === selectedMonth ? "#2557D6" : "#93C5FD"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {activeMonthData && (
                    <div className="border-t border-slate-100 pt-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-slate-500">
                          {activeMonthData.month}월 예상 분배금 · 세전
                        </span>
                        <span className="text-sm font-extrabold text-[#2557D6]">
                          {formatKRW(activeMonthData.total_krw)}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {activeMonthData.breakdown.map((b: any) => (
                          <div key={b.ticker} className="flex justify-between text-xs">
                            <span className="text-slate-700 font-medium">{b.name}</span>
                            <span className="font-bold text-slate-900">{formatKRW(b.amount_krw)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>

      {activePort && (
        <StrategyTargetModal
          open={modalOpen}
          portfolioId={activePort.id}
          portfolioKind={selectedKind}
          editingTarget={editingTarget}
          onClose={() => setModalOpen(false)}
          onSaved={onReload}
        />
      )}
    </div>
  );
}
