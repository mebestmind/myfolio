"use client";

import { useState, useEffect, useCallback } from "react";
import {
  TrendingUp,
  Coins,
  Zap,
  ShieldCheck,
  Plus,
  Pencil,
  Trash2,
  ChevronRight,
  ChevronLeft,
  History,
  AlertTriangle,
  Scale,
  ListPlus,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { api } from "@/lib/api";
import { formatKRW, formatPct, formatPrice, trendColor } from "@/lib/format";
import StrategyTargetModal from "../modals/StrategyTargetModal";
import { MultiReturnChart } from "@/components/StockChartCard";

interface StrategyTabProps {
  strategies: any[];
  summary?: any;
  onReload: () => void;
}

type StrategyKind = "GROWTH" | "SHORT_TERM" | "DIVIDEND" | "PENSION";
type RiskTier = "aggressive" | "balanced" | "conservative";

const RISK_TIERS: { key: RiskTier; label: string; equityScale: number; cashPct: number }[] = [
  { key: "aggressive", label: "공격형", equityScale: 1.0, cashPct: 0 },
  { key: "balanced", label: "중립형", equityScale: 0.8, cashPct: 20 },
  { key: "conservative", label: "안정형", equityScale: 0.55, cashPct: 45 },
];

const STACK_COLORS = ["#16377E", "#2557D6", "#3B82F6", "#0D9488", "#6366F1", "#F59E0B", "#EC4899"];

export default function StrategyTab({ strategies, summary, onReload }: StrategyTabProps) {
  const [activeKind, setActiveKind] = useState<StrategyKind | null>(null);
  const [riskTier, setRiskTier] = useState<RiskTier>("aggressive");
  const [pensionMode, setPensionMode] = useState<"IRP" | "PENSION_SAVING">("IRP");
  const [investmentMan, setInvestmentMan] = useState<number>(5000);
  const [divCalc, setDivCalc] = useState<any>(null);
  const [selectedMonth, setSelectedMonth] = useState<number>(1);
  const [history, setHistory] = useState<any[]>([]);
  const [compareAccId, setCompareAccId] = useState<number | "ALL">("ALL");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<any | null>(null);

  const loadExtras = useCallback(() => {
    api
      .getDividendCalc(investmentMan * 10_000)
      .then(setDivCalc)
      .catch(() => {});
    api
      .getStrategyHistory()
      .then(setHistory)
      .catch(() => {});
  }, [investmentMan]);

  useEffect(() => {
    loadExtras();
  }, [loadExtras, strategies]);

  const growthPort = strategies.find((s) => s.kind === "GROWTH");
  const shortPort = strategies.find((s) => s.kind === "SHORT_TERM");
  const divPort = strategies.find((s) => s.kind === "DIVIDEND");
  const pensionPort = strategies.find((s) => s.kind === "PENSION");

  const portByKind: Record<StrategyKind, any> = {
    GROWTH: growthPort,
    SHORT_TERM: shortPort,
    DIVIDEND: divPort,
    PENSION: pensionPort,
  };
  const activePort = activeKind ? portByKind[activeKind] : null;
  const activeMonthData = divCalc?.monthly?.find((m: any) => m.month === selectedMonth);

  const totalWeight = (activePort?.targets || []).reduce(
    (sum: number, t: any) => sum + Number(t.target_weight || 0),
    0
  );

  const growthBaseRet = Number(growthPort?.weighted_return_pct || 0);
  const growthAggressiveRet = growthBaseRet;
  const growthBalancedRet = Math.round((growthBaseRet * 0.8 + 0.7) * 100) / 100;
  const growthConservativeRet = Math.round((growthBaseRet * 0.55 + 1.5) * 100) / 100;

  const activeRiskMeta = RISK_TIERS.find((r) => r.key === riskTier) || RISK_TIERS[0];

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

  const handleBulkApply = async () => {
    if (!activePort || !bulkText.trim()) return;
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    setBulkSaving(true);
    try {
      for (const line of lines) {
        const parts = line.split(/[,\t]/).map((s) => s.trim());
        if (parts.length < 2) continue;
        const rawTicker = parts[0].toUpperCase();
        const ticker = /^\d{6}$/.test(rawTicker) ? `${rawTicker}.KS` : rawTicker;
        const name = parts[1] || ticker;
        const weight = Number(String(parts[2] || "10").replace(/%/g, "")) || 10;
        const market = ticker.endsWith(".KS") || ticker.endsWith(".KQ") ? "KR" : "US";
        let entryPrice = 0;
        try {
          const q = await api.getQuote(ticker);
          if (q?.price > 0) entryPrice = q.price;
        } catch {
          // 무시
        }
        await api.createStrategyTarget(activePort.id, {
          group_name: activeKind === "PENSION" ? "위험자산" : activeKind === "DIVIDEND" ? "월배당 ETF" : "핵심",
          ticker,
          name,
          market,
          target_weight: weight,
          entry_price: entryPrice,
          dividend_yield: activeKind === "DIVIDEND" ? 6 : 1,
          dividend_months: activeKind === "DIVIDEND" ? "1,2,3,4,5,6,7,8,9,10,11,12" : "3,6,9,12",
          thesis: "일괄 등록",
        });
      }
      setBulkText("");
      setBulkOpen(false);
      onReload();
    } finally {
      setBulkSaving(false);
    }
  };

  // 실제 보유 계좌 vs 전략 목표 리밸런싱 비교 계산
  const accountsList = summary?.accounts || [];
  const compareScope = (() => {
    if (compareAccId === "ALL") {
      const hs = summary?.portfolio_analysis?.holdings || [];
      const totalVal = Number(summary?.portfolio_analysis?.total_value_krw || 0);
      return {
        label: "전체 계좌",
        totalVal,
        byTicker: Object.fromEntries(
          hs.map((h: any) => [String(h.ticker || "").toUpperCase(), { value: h.total_value_krw || 0, name: h.name }])
        ),
      };
    }
    const acc = accountsList.find((a: any) => a.id === compareAccId);
    const hs = acc?.holdings || [];
    const totalVal = Number(acc?.stock_value_krw || 0);
    return {
      label: acc?.name || "선택 계좌",
      totalVal,
      byTicker: Object.fromEntries(
        hs.map((h: any) => [String(h.ticker || "").toUpperCase(), { value: h.value_krw || 0, name: h.name }])
      ),
    };
  })();

  // ================= 1. 허브 화면 (4개 전략 카드) =================
  if (!activeKind) {
    const monthlyDiv5000 = divCalc?.monthly_avg_krw || 0;
    const pensionRisk = Number(pensionPort?.risk_weight_pct || 0);
    const pensionSafe = Number(pensionPort?.safe_weight_pct || 0);
    const pensionOverLimit = pensionRisk > 70;

    return (
      <div className="space-y-3 pb-6">
        {/* 상단 네이비 헤더 */}
        <section className="bg-gradient-to-b from-[#102C6B] to-[#16377E] text-white px-4 pt-4 pb-5">
          <h1 className="text-base font-extrabold">내 전략 포트</h1>
          <p className="text-xs text-blue-200 mt-0.5">
            목적에 맞는 포트를 눌러 목표 비중과 수익률을 관리하세요
          </p>
        </section>

        <div className="px-4 space-y-3 -mt-2">
          {/* 최근 변경 배너 */}
          <div className="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-100">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <History className="w-3.5 h-3.5 text-[#2557D6]" />
                <span>최근 변경</span>
              </div>
              <span className="text-[10.5px] text-slate-400">
                {history.length > 0 ? `최근 ${Math.min(history.length, 3)}건` : "자동 기록"}
              </span>
            </div>
            {history.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {history.slice(0, 3).map((h: any) => (
                  <button
                    key={h.id}
                    onClick={() => setActiveKind((h.kind as StrategyKind) || "GROWTH")}
                    className="w-full py-1.5 flex items-center justify-between text-left hover:bg-slate-50 rounded-lg px-1"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[11px] font-bold text-slate-400 shrink-0">{h.date}</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-[#2557D6] shrink-0">
                        {h.portfolio_name}
                      </span>
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {h.summary}
                      </span>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                포트폴리오 종목을 추가·수정·삭제하면 변경 이력이 자동으로 기록됩니다.
              </p>
            )}
          </div>

          {/* 카드 1: 장기성장 */}
          <button
            onClick={() => setActiveKind("GROWTH")}
            className="w-full bg-white rounded-2xl p-4 shadow-sm border border-slate-100 text-left hover:border-blue-200 transition space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-[#2557D6]" />
                  <h2 className="text-[15px] font-extrabold text-slate-900">장기성장</h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#2557D6]">
                    대표 전략
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {growthPort?.description || "AI 밸류체인 중심 · 공격·중립·안정 3가지"}
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className={`text-lg font-black ${trendColor(growthAggressiveRet)}`}>
                  {formatPct(growthAggressiveRet)}
                </div>
                <div className="text-[10px] text-slate-400">공격형 기준</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="bg-[#F8FAFC] rounded-xl p-2 text-center border border-slate-100">
                <div className="text-[10px] text-slate-500">공격</div>
                <div className={`text-xs font-extrabold mt-0.5 ${trendColor(growthAggressiveRet)}`}>
                  {formatPct(growthAggressiveRet)}
                </div>
              </div>
              <div className="bg-[#F8FAFC] rounded-xl p-2 text-center border border-slate-100">
                <div className="text-[10px] text-slate-500">중립</div>
                <div className={`text-xs font-extrabold mt-0.5 ${trendColor(growthBalancedRet)}`}>
                  {formatPct(growthBalancedRet)}
                </div>
              </div>
              <div className="bg-[#F8FAFC] rounded-xl p-2 text-center border border-slate-100">
                <div className="text-[10px] text-slate-500">안정</div>
                <div className={`text-xs font-extrabold mt-0.5 ${trendColor(growthConservativeRet)}`}>
                  {formatPct(growthConservativeRet)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              <span>구성 {growthPort?.targets?.length || 0}종목 · 성향별 목표 비중 자동 산출</span>
              <span className="font-bold text-[#2557D6] flex items-center">
                자세히 <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>

          {/* 카드 2: 단기포트 */}
          <button
            onClick={() => setActiveKind("SHORT_TERM")}
            className="w-full bg-white rounded-2xl p-4 shadow-sm border border-slate-100 text-left hover:border-amber-200 transition space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-500" />
                  <h2 className="text-[15px] font-extrabold text-slate-900">단기포트</h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                    주간 스윙
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {shortPort?.targets?.length > 0
                    ? `관심 단기 종목 ${shortPort.targets.length}개 추적 중`
                    : "등록된 단기 종목이 없습니다 · 눌러서 관심 종목을 추가해 보세요"}
                </p>
              </div>
              {shortPort?.targets?.length > 0 && (
                <div className="text-right shrink-0">
                  <div className={`text-base font-black ${trendColor(shortPort.weighted_return_pct)}`}>
                    {formatPct(shortPort.weighted_return_pct)}
                  </div>
                  <div className="text-[10px] text-slate-400">평균 수익률</div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1.5 border-t border-slate-100">
              <span>단기 모멘텀 · 진입가 대비 실시간 수익률 체크</span>
              <span className="font-bold text-amber-600 flex items-center">
                관리하기 <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>

          {/* 카드 3: 현금배당 */}
          <button
            onClick={() => setActiveKind("DIVIDEND")}
            className="w-full bg-white rounded-2xl p-4 shadow-sm border border-slate-100 text-left hover:border-teal-200 transition space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-[#0D9488]" />
                  <h2 className="text-[15px] font-extrabold text-slate-900">현금배당</h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-[#0D9488]">
                    월 현금흐름
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  배당으로 매달 현금이 들어오는 자산
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-lg font-black text-[#0D9488]">
                  연 {divPort?.expected_dividend_yield_pct || 0}%
                </div>
                <div className="text-[10px] text-slate-400">예상 세전</div>
              </div>
            </div>

            <div className="bg-[#F0FDFA] border border-teal-100 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                월배당 <span className="font-extrabold text-[#0D9488]">{divPort?.monthly_div_ratio_pct ?? 100}%</span> · 5,000만 원 →
              </span>
              <span className="font-extrabold text-[#0F766E]">
                월 약 {formatKRW(monthlyDiv5000, true)}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              <span>구성 {divPort?.targets?.length || 0}종목 · 월별 분배금 계산기</span>
              <span className="font-bold text-[#0D9488] flex items-center">
                자세히 <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>

          {/* 카드 4: IRP / 연저펀 */}
          <button
            onClick={() => setActiveKind("PENSION")}
            className="w-full bg-white rounded-2xl p-4 shadow-sm border border-slate-100 text-left hover:border-indigo-200 transition space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  <h2 className="text-[15px] font-extrabold text-slate-900">IRP / 연저펀</h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                    연금 70:30
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  연금 계좌용 · IRP 위험자산 70% 한도 맞춤 ETF 구성
                </p>
              </div>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                  pensionOverLimit
                    ? "bg-rose-50 text-rose-600"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {pensionOverLimit ? "한도 초과" : "규정 적합"}
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-indigo-700">위험자산 {pensionRisk}%</span>
                <span className="text-emerald-700">안전자산 {pensionSafe}%</span>
              </div>
              <div className="w-full h-2.5 rounded-full overflow-hidden flex bg-slate-100">
                <div
                  style={{ width: `${Math.min(100, pensionRisk)}%` }}
                  className={pensionOverLimit ? "bg-rose-500" : "bg-indigo-600"}
                />
                <div
                  style={{ width: `${Math.min(100, pensionSafe)}%` }}
                  className="bg-emerald-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              <span>ETF {pensionPort?.targets?.length || 0}종목 · IRP 위험 70 · 안전 30</span>
              <span className="font-bold text-indigo-600 flex items-center">
                자세히 <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // ================= 2. 상세 화면 =================
  return (
    <div className="space-y-3 pb-6">
      {/* 상단 뒤로가기 바 */}
      <div className="bg-[#102C6B] text-white px-4 py-3 flex items-center justify-between">
        <button
          onClick={() => setActiveKind(null)}
          className="flex items-center gap-1 text-xs font-bold text-blue-100 hover:text-white"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>전체 전략</span>
        </button>
        <div className="text-sm font-extrabold">{activePort?.name || "전략 상세"}</div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setBulkOpen((v) => !v)}
            className="flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-full bg-white/10 hover:bg-white/20"
            title="텍스트로 여러 종목 한 번에 추가"
          >
            <ListPlus className="w-3.5 h-3.5" /> 일괄
          </button>
          <button
            onClick={openAdd}
            className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25"
          >
            <Plus className="w-3.5 h-3.5" /> 추가
          </button>
        </div>
      </div>

      <div className="px-4 space-y-3">
        {/* 빠른 일괄 입력 패널 */}
        {bulkOpen && activePort && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-blue-100 space-y-2.5">
            <div className="text-xs font-extrabold text-[#102C6B]">
              종목 일괄 추가 (한 줄에 티커, 종목명, 목표비중%)
            </div>
            <textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={4}
              placeholder={"005930.KS, 삼성전자, 15\n000660.KS, SK하이닉스, 20\nNVDA, 엔비디아, 25"}
              className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setBulkOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-500"
              >
                취소
              </button>
              <button
                disabled={bulkSaving}
                onClick={handleBulkApply}
                className="px-4 py-1.5 rounded-lg bg-[#2557D6] text-white text-xs font-bold"
              >
                {bulkSaving ? "현재가 조회 및 반영 중..." : "일괄 반영"}
              </button>
            </div>
          </div>
        )}
        {/* 장기성장 성향 전환 + 벤치마크 비교 곡선 */}
        {activeKind === "GROWTH" && (
          <>
            <div className="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-100 space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
                {RISK_TIERS.map((rt) => (
                  <button
                    key={rt.key}
                    onClick={() => setRiskTier(rt.key)}
                    className={`py-1.5 text-xs font-bold rounded-lg transition ${
                      riskTier === rt.key
                        ? "bg-[#102C6B] text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {rt.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs px-1">
                <span className="text-slate-500">
                  주식 목표 <span className="font-bold text-slate-900">{Math.round(activeRiskMeta.equityScale * 100)}%</span>
                  {activeRiskMeta.cashPct > 0 && (
                    <>
                      {" "}· 현금/채권 완충 <span className="font-bold text-emerald-700">{activeRiskMeta.cashPct}%</span>
                    </>
                  )}
                </span>
                <span
                  className={`font-extrabold ${trendColor(
                    riskTier === "aggressive"
                      ? growthAggressiveRet
                      : riskTier === "balanced"
                      ? growthBalancedRet
                      : growthConservativeRet
                  )}`}
                >
                  {formatPct(
                    riskTier === "aggressive"
                      ? growthAggressiveRet
                      : riskTier === "balanced"
                      ? growthBalancedRet
                      : growthConservativeRet
                  )}
                </span>
              </div>
            </div>

            {activePort?.targets?.length > 0 && (
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">핵심 종목 vs 코스피 · 나스닥 추이</h2>
                  <span className="text-[10.5px] text-slate-400">0% 정규화 비교</span>
                </div>
                <MultiReturnChart
                  items={[
                    ...activePort.targets.slice(0, 3).map((t: any) => ({ ticker: t.ticker, name: t.name })),
                    { ticker: "^KS11", name: "코스피" },
                    { ticker: "^IXIC", name: "나스닥" },
                  ]}
                />
              </div>
            )}
          </>
        )}

        {/* IRP / 연저펀 모드 전환 및 규정 게이지 */}
        {activeKind === "PENSION" && activePort && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setPensionMode("IRP")}
                className={`py-1.5 text-xs font-bold rounded-lg transition ${
                  pensionMode === "IRP" ? "bg-[#102C6B] text-white shadow-sm" : "text-slate-600"
                }`}
              >
                IRP (위험 70 · 안전 30)
              </button>
              <button
                onClick={() => setPensionMode("PENSION_SAVING")}
                className={`py-1.5 text-xs font-bold rounded-lg transition ${
                  pensionMode === "PENSION_SAVING" ? "bg-[#102C6B] text-white shadow-sm" : "text-slate-600"
                }`}
              >
                연금저축 (한도 없음)
              </button>
            </div>

            {pensionMode === "IRP" ? (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">IRP 위험자산 70% 한도 점검</h2>
                  {activePort.risk_weight_pct > 70 ? (
                    <span className="flex items-center gap-1 text-[11px] font-extrabold text-rose-600">
                      <AlertTriangle className="w-3.5 h-3.5" /> 70% 초과
                    </span>
                  ) : (
                    <span className="text-[11px] font-extrabold text-emerald-700">규정 적합</span>
                  )}
                </div>
                <div className="w-full h-3 rounded-full overflow-hidden flex bg-slate-100">
                  <div
                    style={{ width: `${Math.min(100, activePort.risk_weight_pct)}%` }}
                    className={activePort.risk_weight_pct > 70 ? "bg-rose-500" : "bg-indigo-600"}
                  />
                  <div
                    style={{ width: `${Math.min(100, activePort.safe_weight_pct)}%` }}
                    className="bg-emerald-500"
                  />
                </div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>위험자산(주식 ETF): <b>{activePort.risk_weight_pct}%</b></span>
                  <span>안전자산(채권·MMF): <b>{activePort.safe_weight_pct}%</b></span>
                </div>
              </>
            ) : (
              <div className="rounded-xl bg-blue-50/60 border border-blue-100 p-3 text-xs text-slate-700">
                <b>연금저축펀드</b>는 IRP와 달리 위험자산 70% 한도가 없어 주식형 ETF를 100%까지 담을 수 있습니다. (단, 레버리지·인버스 ETF는 제한)
              </div>
            )}
          </div>
        )}

        {/* 공통 목표 구성 카드 */}
        {activePort && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">{activePort.name} 구성 종목</h2>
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
                <p className="text-[11px] text-slate-500 mt-0.5">{activePort.description}</p>
              </div>
              <button
                type="button"
                onClick={openAdd}
                className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-xl bg-blue-50 text-[#2557D6] hover:bg-blue-100 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> 종목 추가
              </button>
            </div>

            {activePort.targets?.length > 0 && (
              <div className="w-full h-3 rounded-full overflow-hidden flex mb-4 bg-slate-100">
                {activePort.targets.map((t: any, i: number) => {
                  const pct = totalWeight > 0 ? (t.target_weight / totalWeight) * 100 : 0;
                  return (
                    <div
                      key={t.id}
                      style={{ width: `${pct}%`, backgroundColor: STACK_COLORS[i % STACK_COLORS.length] }}
                      title={`${t.name} ${t.target_weight}%`}
                    />
                  );
                })}
              </div>
            )}

            {activePort.targets?.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs text-slate-400">아직 등록된 종목이 없습니다.</p>
                <button
                  onClick={openAdd}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#2557D6] text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> 첫 종목 추가하기
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {activePort.targets.map((t: any) => {
                  const scaledWeight =
                    activeKind === "GROWTH"
                      ? Math.round(t.target_weight * activeRiskMeta.equityScale * 10) / 10
                      : t.target_weight;
                  return (
                    <div key={t.id} className="py-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                            {t.group_name}
                          </span>
                          <span className="text-sm font-bold text-slate-900 truncate">{t.name}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {t.thesis || t.ticker}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="text-xs font-bold text-[#16377E]">
                            목표 {scaledWeight}%
                          </div>
                          {activeKind === "DIVIDEND" ? (
                            <div className="text-xs font-bold text-[#0D9488] mt-0.5">
                              연 {t.dividend_yield}%
                            </div>
                          ) : (
                            <div className={`text-xs font-bold mt-0.5 ${trendColor(t.return_pct)}`}>
                              {formatPct(t.return_pct)}
                            </div>
                          )}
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
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 내 실제 보유 자산 vs 전략 목표 리밸런싱 비교 */}
        {activePort && activePort.targets?.length > 0 && compareScope.totalVal > 0 && (
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-[#2557D6]" />
                <h2 className="text-sm font-bold text-slate-900">내 보유 vs 목표 비중 리밸런싱</h2>
              </div>
              <span className="text-[11px] font-bold text-[#16377E]">
                기준 {formatKRW(compareScope.totalVal, true)}
              </span>
            </div>

            {/* 비교 대상 계좌 선택 */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setCompareAccId("ALL")}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 transition ${
                  compareAccId === "ALL"
                    ? "bg-[#102C6B] text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                전체 계좌
              </button>
              {accountsList.map((acc: any) => (
                <button
                  key={acc.id}
                  onClick={() => setCompareAccId(acc.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 transition ${
                    compareAccId === acc.id
                      ? "bg-[#102C6B] text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {acc.name}
                </button>
              ))}
            </div>

            <div className="divide-y divide-slate-100">
              {activePort.targets.map((t: any) => {
                const targetPct =
                  activeKind === "GROWTH"
                    ? Math.round(t.target_weight * activeRiskMeta.equityScale * 10) / 10
                    : Number(t.target_weight || 0);
                const held = compareScope.byTicker[String(t.ticker || "").toUpperCase()];
                const actualVal = Number(held?.value || 0);
                const actualPct =
                  compareScope.totalVal > 0
                    ? Math.round((actualVal / compareScope.totalVal) * 1000) / 10
                    : 0;
                const diffPct = Math.round((targetPct - actualPct) * 10) / 10;
                const diffKrw = Math.round(compareScope.totalVal * (diffPct / 100));
                const isBuy = diffKrw > 50_000;
                const isSell = diffKrw < -50_000;

                return (
                  <div key={t.id} className="py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 truncate">{t.name}</span>
                      <span
                        className={`text-[11px] font-extrabold shrink-0 ${
                          isBuy
                            ? "text-[#DC2626]"
                            : isSell
                            ? "text-[#2563EB]"
                            : "text-emerald-600"
                        }`}
                      >
                        {isBuy
                          ? `+${formatKRW(diffKrw, true)} 매수`
                          : isSell
                          ? `-${formatKRW(Math.abs(diffKrw), true)} 매도`
                          : "적정 비중"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>
                        목표 <b className="text-slate-800">{targetPct}%</b> · 현재{" "}
                        <b className="text-slate-800">{actualPct}%</b> ({formatKRW(actualVal, true)})
                      </span>
                      <span className="font-bold">
                        {diffPct >= 0 ? "+" : ""}
                        {diffPct.toFixed(1)}%p
                      </span>
                    </div>
                    <div className="relative w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2557D6]/80 rounded-full"
                        style={{ width: `${Math.min(100, actualPct)}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-slate-900"
                        style={{ left: `${Math.min(100, targetPct)}%` }}
                        title={`목표 ${targetPct}%`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 현금배당 계산기 (DIVIDEND 상세에서만 표시) */}
        {activeKind === "DIVIDEND" && divPort && (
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
        )}
      </div>

      {activePort && activeKind && (
        <StrategyTargetModal
          open={modalOpen}
          portfolioId={activePort.id}
          portfolioKind={activeKind}
          editingTarget={editingTarget}
          onClose={() => setModalOpen(false)}
          onSaved={onReload}
        />
      )}
    </div>
  );
}
