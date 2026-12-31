"use client";

import { useState, useEffect, useMemo } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { api } from "@/lib/api";

type PerfRange = "since" | "1m" | "3m";
type RiskTier = "aggressive" | "balanced" | "conservative";

interface TargetItem {
  id: number;
  ticker: string;
  name: string;
  target_weight: number;
}

interface StrategyPerformanceCardProps {
  targets: TargetItem[];
  riskTier: RiskTier;
  onChangeRiskTier: (tier: RiskTier) => void;
}

const TIERS: { key: RiskTier; label: string; sub: string; equityScale: number }[] = [
  { key: "aggressive", label: "공격형", sub: "주식 90 · 현금 10", equityScale: 1.0 },
  { key: "balanced", label: "중립형", sub: "주식 75 · 현금 25", equityScale: 0.82 },
  { key: "conservative", label: "안정형", sub: "주식 55 · 현금 45", equityScale: 0.6 },
];

export default function StrategyPerformanceCard({
  targets,
  riskTier,
  onChangeRiskTier,
}: StrategyPerformanceCardProps) {
  const [range, setRange] = useState<PerfRange>("since");
  const [rulesOpen, setRulesOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [seriesMap, setSeriesMap] = useState<Record<string, { d: string; c: number }[]>>({});
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const tickerKey = targets.map((t) => t.ticker).join(",");

  useEffect(() => {
    let alive = true;
    const allTickers = [...new Set([...targets.map((t) => t.ticker), "^KS11", "^IXIC"])];
    if (allTickers.length === 0) return;
    setLoading(true);
    Promise.all(allTickers.map((tk) => api.getStockChart(tk, "3mo", "1d")))
      .then((resList) => {
        if (!alive) return;
        const map: Record<string, { d: string; c: number }[]> = {};
        allTickers.forEach((tk, i) => {
          map[tk] = resList[i]?.points || [];
        });
        setSeriesMap(map);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickerKey]);

  const activeTier = TIERS.find((t) => t.key === riskTier) || TIERS[0];

  // Build aligned weighted portfolio return curve vs KOSPI vs NASDAQ
  const curve = useMemo(() => {
    const ks = seriesMap["^KS11"] || [];
    const nq = seriesMap["^IXIC"] || [];
    const refDates = (ks.length >= 10 ? ks : nq).map((p) => p.d);
    if (refDates.length < 3) return [];

    const cut = range === "1m" ? 21 : range === "since" ? 30 : 63;
    const dates = refDates.slice(-cut);

    const lookup = (tk: string) => {
      const pts = seriesMap[tk] || [];
      const m = new Map(pts.map((p) => [p.d, p.c]));
      let last = pts.length ? pts[0].c : 0;
      const vals: number[] = [];
      for (const d of dates) {
        if (m.has(d)) last = m.get(d)!;
        vals.push(last);
      }
      return vals;
    };

    const ksVals = lookup("^KS11");
    const nqVals = lookup("^IXIC");
    const ks0 = ksVals[0] || 1;
    const nq0 = nqVals[0] || 1;

    const totalW = targets.reduce((s, t) => s + Number(t.target_weight || 0), 0) || 100;
    const targetSeries = targets.map((t) => {
      const vals = lookup(t.ticker);
      const v0 = vals[0] || 0;
      return { weight: Number(t.target_weight || 0) / totalW, vals, v0 };
    });

    return dates.map((d, i) => {
      let portPct = 0;
      let validW = 0;
      for (const ts of targetSeries) {
        if (ts.v0 > 0 && ts.vals[i] > 0) {
          portPct += ts.weight * (((ts.vals[i] / ts.v0) - 1) * 100);
          validW += ts.weight;
        }
      }
      const normPort = validW > 0 ? (portPct / validW) * activeTier.equityScale : 0;
      const ksPct = ks0 > 0 && ksVals[i] > 0 ? ((ksVals[i] / ks0) - 1) * 100 : 0;
      const nqPct = nq0 > 0 && nqVals[i] > 0 ? ((nqVals[i] / nq0) - 1) * 100 : 0;
      return {
        d,
        port: Math.round(normPort * 10) / 10,
        kospi: Math.round(ksPct * 10) / 10,
        nasdaq: Math.round(nqPct * 10) / 10,
      };
    });
  }, [seriesMap, targets, range, activeTier.equityScale]);

  const last = curve.length ? curve[curve.length - 1] : { d: "", port: 0, kospi: 0, nasdaq: 0 };
  const vsKospi = Math.round((last.port - last.kospi) * 10) / 10;

  // SVG dimensions
  const W = 360;
  const H = 165;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = curve.length;

  const yBounds = useMemo(() => {
    if (n < 2) return { min: -10, max: 15 };
    const vals = curve.flatMap((c) => [c.port, c.kospi, c.nasdaq, 0]);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = Math.max(2, (hi - lo) * 0.12);
    return { min: lo - pad, max: hi + pad };
  }, [curve, n]);

  const xOf = (i: number) => padL + (i / Math.max(1, n - 1)) * plotW;
  const yOf = (v: number) =>
    padT + plotH - ((v - yBounds.min) / Math.max(1e-6, yBounds.max - yBounds.min)) * plotH;

  const buildPath = (key: "port" | "kospi" | "nasdaq") =>
    curve
      .map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(pt[key]).toFixed(1)}`)
      .join(" ");

  const yTicks = [0, 0.33, 0.66, 1].map(
    (f) => Math.round(yBounds.min + (yBounds.max - yBounds.min) * f)
  );
  const activePt = hoverIdx !== null && curve[hoverIdx] ? curve[hoverIdx] : null;

  const handlePointer = (clientX: number, rect: DOMRect) => {
    if (n < 2) return;
    const relX = ((clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(padL, Math.min(W - padR, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (n - 1));
    setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
  };

  return (
    <div className="space-y-3">
      {/* 상단 네이비 성향 히어로 */}
      <div className="bg-gradient-to-b from-[#102C6B] to-[#16377E] text-white rounded-2xl p-4 space-y-3 shadow-sm">
        <div className="grid grid-cols-3 gap-1.5">
          {TIERS.map((t) => {
            const active = riskTier === t.key;
            return (
              <button
                key={t.key}
                onClick={() => onChangeRiskTier(t.key)}
                className={`rounded-xl py-2 px-1.5 text-center border transition ${
                  active
                    ? "bg-white text-[#102C6B] border-white shadow"
                    : "bg-white/10 text-blue-100 border-white/15 hover:bg-white/15"
                }`}
              >
                <div className="text-xs font-extrabold">{t.label}</div>
                <div className={`text-[9.5px] mt-0.5 ${active ? "text-slate-500" : "text-blue-200"}`}>
                  {t.sub}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px] text-blue-200">
          <span>
            {activeTier.label} 누적 수익률 ·{" "}
            {range === "since" ? "설정 이후" : range === "1m" ? "최근 1달" : "최근 3달"}
          </span>
          {last.d && <span>기준일 {last.d.replace(/-/g, ".")} 종가</span>}
        </div>

        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-black tracking-tight">
            {last.port >= 0 ? "+" : ""}
            {last.port.toFixed(1)}%
          </span>
          <span className="text-xs font-bold text-blue-200">
            코스피 대비 {vsKospi >= 0 ? "+" : ""}
            {vsKospi.toFixed(1)}%p
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2.5 py-1 rounded-full bg-white/12 text-[11px] font-bold">
            — 코스피 {last.kospi >= 0 ? "+" : ""}
            {last.kospi.toFixed(1)}%
          </span>
          <span className="px-2.5 py-1 rounded-full bg-white/12 text-[11px] font-bold">
            ··· 나스닥 {last.nasdaq >= 0 ? "+" : ""}
            {last.nasdaq.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* 성과 추이 차트 카드 */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-900">성과 추이</h2>
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
            {[
              { key: "since" as PerfRange, label: "설정 이후" },
              { key: "1m" as PerfRange, label: "1달" },
              { key: "3m" as PerfRange, label: "3달" },
            ].map((r) => (
              <button
                key={r.key}
                onClick={() => setRange(r.key)}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition ${
                  range === r.key
                    ? "bg-white text-[#2557D6] shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {activePt && (
          <div className="bg-[#111E32] text-white rounded-lg px-2.5 py-1 text-[10.5px] flex items-center justify-between">
            <span className="font-bold">{activePt.d}</span>
            <span>
              포트 <b>{activePt.port >= 0 ? "+" : ""}{activePt.port.toFixed(1)}%</b> · 코스피{" "}
              <b>{activePt.kospi >= 0 ? "+" : ""}{activePt.kospi.toFixed(1)}%</b> · 나스닥{" "}
              <b>{activePt.nasdaq >= 0 ? "+" : ""}{activePt.nasdaq.toFixed(1)}%</b>
            </span>
          </div>
        )}

        {loading ? (
          <div className="h-40 flex items-center justify-center text-xs text-slate-400">
            포트폴리오 성과 추이를 계산하는 중...
          </div>
        ) : n < 2 ? (
          <div className="h-32 flex items-center justify-center text-xs text-slate-400">
            시계열 데이터가 부족합니다.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto select-none touch-pan-y"
            onMouseMove={(e) => handlePointer(e.clientX, e.currentTarget.getBoundingClientRect())}
            onMouseLeave={() => setHoverIdx(null)}
            onTouchMove={(e) => {
              if (e.touches[0]) handlePointer(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
            }}
            onTouchEnd={() => setHoverIdx(null)}
          >
            {yTicks.map((t, i) => {
              const y = yOf(t);
              return (
                <g key={i}>
                  <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#E2E8F0" strokeWidth={1} />
                  <text x={padL - 5} y={y + 3} textAnchor="end" fontSize={9} fill="#94A3B8">
                    {t >= 0 ? `${t}%` : `${t}%`}
                  </text>
                </g>
              );
            })}

            {yBounds.min < 0 && yBounds.max > 0 && (
              <line
                x1={padL}
                x2={W - padR}
                y1={yOf(0)}
                y2={yOf(0)}
                stroke="#CBD5E1"
                strokeWidth={1}
              />
            )}

            {/* 코스피 점선 */}
            <path
              d={buildPath("kospi")}
              fill="none"
              stroke="#64748B"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
            {/* 나스닥 점선 */}
            <path
              d={buildPath("nasdaq")}
              fill="none"
              stroke="#0D9488"
              strokeWidth={1.5}
              strokeDasharray="2 3"
            />
            {/* 포트폴리오 파란 실선 */}
            <path
              d={buildPath("port")}
              fill="none"
              stroke="#1D4ED8"
              strokeWidth={2.2}
              strokeLinejoin="round"
            />

            {/* 말단 점 */}
            <circle cx={xOf(n - 1)} cy={yOf(last.kospi)} r={3} fill="#64748B" />
            <circle cx={xOf(n - 1)} cy={yOf(last.nasdaq)} r={3} fill="#0D9488" />
            <circle cx={xOf(n - 1)} cy={yOf(last.port)} r={3.5} fill="#1D4ED8" />

            {hoverIdx !== null && activePt && (
              <g>
                <line
                  x1={xOf(hoverIdx)}
                  x2={xOf(hoverIdx)}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="#2557D6"
                  strokeWidth={1}
                  strokeDasharray="3 2"
                />
                <circle
                  cx={xOf(hoverIdx)}
                  cy={yOf(activePt.port)}
                  r={4}
                  fill="#1D4ED8"
                  stroke="#FFF"
                  strokeWidth={1.5}
                />
              </g>
            )}

            <text x={padL} y={H - 5} fontSize={9.5} fill="#64748B">
              {curve[0].d.slice(5).replace("-", ".")}
            </text>
            <text x={W - padR} y={H - 5} textAnchor="end" fontSize={9.5} fill="#64748B">
              {last.d.slice(5).replace("-", ".")}
            </text>
          </svg>
        )}

        {/* 리밸런싱 규칙 (접이식) */}
        <div className="border-t border-slate-100 pt-2.5">
          <button
            type="button"
            onClick={() => setRulesOpen((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-extrabold text-slate-900 py-0.5"
          >
            <span>리밸런싱 규칙</span>
            {rulesOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>
          {rulesOpen && (
            <ul className="mt-2 space-y-1.5 text-[11.5px] text-slate-600 list-disc pl-4 leading-relaxed">
              <li>매달 첫 거래일에 목표 비중과 실제 비중을 점검해요.</li>
              <li>
                처음 비중에서 <b>25% 넘게 벗어난 종목</b>이 하나라도 있으면 전체를 목표 비중으로
                되돌려요. (예: 20% 종목이 25% 초과 또는 15% 미만)
              </li>
              <li>
                한 종목은 <b>최대 25%</b>까지만 담아요. 점검 때 25%를 넘은 종목이 있으면 목표 비중으로
                조정해요.
              </li>
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
