"use client";

import { useState, useEffect, useMemo } from "react";
import { api } from "@/lib/api";
import { formatPct, trendColor } from "@/lib/format";

type ChartRange = "1mo" | "3mo" | "6mo" | "1y" | "3y";
type ChartInterval = "1d" | "1wk" | "1mo";
type BenchKey = "none" | "^KS11" | "^GSPC";

interface Point {
  d: string;
  c: number;
}

const RANGES: { key: ChartRange; label: string }[] = [
  { key: "1mo", label: "1개월" },
  { key: "3mo", label: "3개월" },
  { key: "6mo", label: "6개월" },
  { key: "1y", label: "1년" },
  { key: "3y", label: "3년" },
];

const INTERVALS: { key: ChartInterval; label: string }[] = [
  { key: "1d", label: "일봉" },
  { key: "1wk", label: "주봉" },
  { key: "1mo", label: "월봉" },
];

const MULTI_COLORS = ["#16377E", "#DC2626", "#0D9488", "#D97706", "#7C3AED", "#EC4899"];

function fmtPriceVal(v: number, currency: string) {
  if (currency === "USD") return `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  return `${Math.round(v).toLocaleString()}원`;
}

function calcRetOverDays(pts: Point[], days: number): number | null {
  if (pts.length < 3) return null;
  const idx = Math.max(0, pts.length - 1 - days);
  const start = pts[idx]?.c;
  const end = pts[pts.length - 1]?.c;
  if (!start || start <= 0 || !end) return null;
  return Math.round(((end / start - 1) * 100) * 10) / 10;
}

export function StockChartCard({
  ticker,
  name,
  initialPrice,
  initialChangePct,
  initialCurrency,
}: {
  ticker: string;
  name: string;
  initialPrice?: number;
  initialChangePct?: number;
  initialCurrency?: string;
}) {
  const [range, setRange] = useState<ChartRange>("1y");
  const [interval, setInterval] = useState<ChartInterval>("1d");
  const [bench, setBench] = useState<BenchKey>("none");
  const [loading, setLoading] = useState(true);
  const [chart, setChart] = useState<any>(null);
  const [full1y, setFull1y] = useState<Point[]>([]);
  const [benchPts, setBenchPts] = useState<Point[]>([]);
  const [bench1y, setBench1y] = useState<Point[]>([]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      api.getStockChart(ticker, range, interval),
      api.getStockChart(ticker, "1y", "1d"),
      bench !== "none" ? api.getStockChart(bench, range, interval) : Promise.resolve(null),
      bench !== "none" ? api.getStockChart(bench, "1y", "1d") : Promise.resolve(null),
    ])
      .then(([mainRes, y1Res, bRes, b1yRes]) => {
        if (!alive) return;
        setChart(mainRes);
        setFull1y(y1Res?.points || []);
        setBenchPts(bRes?.points || []);
        setBench1y(b1yRes?.points || []);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [ticker, range, interval, bench]);

  const points: Point[] = chart?.points || [];
  const currency = chart?.currency || initialCurrency || (ticker.endsWith(".KS") || ticker.endsWith(".KQ") ? "KRW" : "USD");
  const price = chart?.price || initialPrice || (points.length ? points[points.length - 1].c : 0);
  const changePct = chart?.change_pct ?? initialChangePct ?? 0;

  // Benchmark alignment by date
  const aligned = useMemo(() => {
    if (points.length < 2) return [];
    const s0 = points[0].c || 1;
    const bMap = new Map(benchPts.map((p) => [p.d, p.c]));
    // find first available benchmark point >= points[0].d
    let lastB = benchPts.length ? benchPts[0].c : 0;
    let b0 = 0;
    return points.map((p) => {
      if (bMap.has(p.d)) lastB = bMap.get(p.d)!;
      if (b0 === 0 && lastB > 0) b0 = lastB;
      const stockPct = ((p.c / s0) - 1) * 100;
      const benchPct = b0 > 0 && lastB > 0 ? ((lastB / b0) - 1) * 100 : null;
      return { d: p.d, c: p.c, stockPct, benchPct };
    });
  }, [points, benchPts]);

  const isCompare = bench !== "none" && benchPts.length >= 2;
  const periodRet =
    aligned.length >= 2 ? Math.round(aligned[aligned.length - 1].stockPct * 10) / 10 : null;
  const benchPeriodRet =
    isCompare && aligned.length >= 2 && aligned[aligned.length - 1].benchPct !== null
      ? Math.round((aligned[aligned.length - 1].benchPct as number) * 10) / 10
      : null;

  const W = 360;
  const H = 175;
  const padL = 42;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = aligned.length;

  const yBounds = useMemo(() => {
    if (n < 2) return { min: 0, max: 1 };
    const vals: number[] = [];
    aligned.forEach((p) => {
      if (isCompare) {
        vals.push(p.stockPct);
        if (p.benchPct !== null) vals.push(p.benchPct);
      } else {
        vals.push(p.c);
      }
    });
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = (hi - lo) * 0.08 || 1;
    return { min: lo - pad, max: hi + pad };
  }, [aligned, isCompare, n]);

  const xOf = (i: number) => padL + (i / Math.max(1, n - 1)) * plotW;
  const yOf = (v: number) =>
    padT + plotH - ((v - yBounds.min) / Math.max(1e-6, yBounds.max - yBounds.min)) * plotH;

  const mainPath =
    n >= 2
      ? aligned
          .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(isCompare ? p.stockPct : p.c).toFixed(1)}`)
          .join(" ")
      : "";
  const areaPath =
    !isCompare && n >= 2
      ? `${mainPath} L${xOf(n - 1).toFixed(1)},${(padT + plotH).toFixed(1)} L${padL},${(padT + plotH).toFixed(1)} Z`
      : "";
  const benchPath =
    isCompare && n >= 2
      ? aligned
          .filter((p) => p.benchPct !== null)
          .map((p, i) => {
            const origIdx = aligned.indexOf(p);
            return `${i === 0 ? "M" : "L"}${xOf(origIdx).toFixed(1)},${yOf(p.benchPct as number).toFixed(1)}`;
          })
          .join(" ")
      : "";

  const yTicks = [0, 0.33, 0.66, 1].map(
    (f) => yBounds.min + (yBounds.max - yBounds.min) * f
  );
  const activePt = hoverIdx !== null && aligned[hoverIdx] ? aligned[hoverIdx] : null;
  const strokeColor =
    periodRet !== null && periodRet < 0 ? "#2563EB" : "#DC2626";

  const handlePointer = (clientX: number, rect: DOMRect) => {
    if (n < 2) return;
    const relX = ((clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(padL, Math.min(W - padR, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (n - 1));
    setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
  };

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
      {/* 종목 헤더 */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h3 className="text-base font-extrabold text-slate-900">{name}</h3>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
              {chart?.ticker || ticker}
            </span>
          </div>
          {chart?.high52w && chart?.low52w && (
            <div className="text-[10.5px] text-slate-400 mt-0.5">
              52주 최고 {fmtPriceVal(chart.high52w, currency)} · 최저 {fmtPriceVal(chart.low52w, currency)}
            </div>
          )}
        </div>
        <div className="text-right shrink-0">
          <div className="text-base font-black text-slate-900">
            {price > 0 ? fmtPriceVal(price, currency) : "-"}
          </div>
          <div className={`text-xs font-bold ${trendColor(changePct)}`}>
            {formatPct(changePct)}
          </div>
        </div>
      </div>

      {/* 일봉/주봉/월봉 + 기간 + 지수 비교 컨트롤 */}
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
          {INTERVALS.map((iv) => (
            <button
              key={iv.key}
              onClick={() => setInterval(iv.key)}
              className={`px-2 py-0.5 text-[11px] font-bold rounded-md transition ${
                interval === iv.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              {iv.label}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`px-2 py-0.5 text-[11px] font-bold rounded-md transition ${
                range === r.key ? "bg-white text-[#102C6B] shadow-sm" : "text-slate-500"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {[
          { key: "none" as BenchKey, label: "주가만" },
          { key: "^KS11" as BenchKey, label: "비교: 코스피" },
          { key: "^GSPC" as BenchKey, label: "비교: S&P500" },
        ].map((b) => (
          <button
            key={b.key}
            onClick={() => setBench(b.key)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
              bench === b.key
                ? "bg-[#111E32] text-white border-[#111E32]"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {b.label}
          </button>
        ))}
        {periodRet !== null && (
          <span className="ml-auto text-[11px] font-bold text-slate-700">
            기간{" "}
            <span className={trendColor(periodRet)}>
              {periodRet >= 0 ? "+" : ""}
              {periodRet.toFixed(1)}%
            </span>
            {benchPeriodRet !== null && (
              <span className="text-slate-500">
                {" "}
                (지수 대비{" "}
                <b className={trendColor(periodRet - benchPeriodRet)}>
                  {periodRet - benchPeriodRet >= 0 ? "+" : ""}
                  {(periodRet - benchPeriodRet).toFixed(1)}%p
                </b>
                )
              </span>
            )}
          </span>
        )}
      </div>

      {/* 호버 툴팁 바 */}
      {activePt && (
        <div className="bg-[#111E32] text-white rounded-lg px-2.5 py-1 text-[10.5px] flex items-center justify-between">
          <span className="font-bold">{activePt.d}</span>
          <span>
            {fmtPriceVal(activePt.c, currency)} ({activePt.stockPct >= 0 ? "+" : ""}
            {activePt.stockPct.toFixed(1)}%)
            {isCompare && activePt.benchPct !== null
              ? ` · 지수 ${activePt.benchPct >= 0 ? "+" : ""}${activePt.benchPct.toFixed(1)}%`
              : ""}
          </span>
        </div>
      )}

      {/* 차트 영역 */}
      {loading ? (
        <div className="h-40 flex items-center justify-center text-xs text-slate-400">
          주가 차트를 불러오는 중...
        </div>
      ) : n < 2 ? (
        <div className="h-32 flex items-center justify-center text-xs text-slate-400 bg-slate-50 rounded-xl text-center px-4">
          해당 종목의 차트 시계열을 찾을 수 없습니다. (배포 환경에서는 실시간 조회 지원)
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
                <text x={padL - 5} y={y + 3} textAnchor="end" fontSize={8.5} fill="#94A3B8">
                  {isCompare
                    ? `${t >= 0 ? "+" : ""}${Math.round(t)}%`
                    : currency === "USD"
                    ? `$${Math.round(t)}`
                    : Math.abs(t) >= 10000
                    ? `${(t / 10000).toFixed(1)}만`
                    : `${Math.round(t).toLocaleString()}`}
                </text>
              </g>
            );
          })}

          {isCompare && yBounds.min < 0 && yBounds.max > 0 && (
            <line
              x1={padL}
              x2={W - padR}
              y1={yOf(0)}
              y2={yOf(0)}
              stroke="#94A3B8"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          )}

          {!isCompare && areaPath && (
            <path d={areaPath} fill={strokeColor} fillOpacity={0.08} />
          )}

          {isCompare && benchPath && (
            <path
              d={benchPath}
              fill="none"
              stroke="#94A3B8"
              strokeWidth={1.6}
              strokeDasharray="4 3"
            />
          )}

          <path
            d={mainPath}
            fill="none"
            stroke={isCompare ? "#16377E" : strokeColor}
            strokeWidth={2}
            strokeLinejoin="round"
          />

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
                cy={yOf(isCompare ? activePt.stockPct : activePt.c)}
                r={3.8}
                fill="#2557D6"
                stroke="#FFF"
                strokeWidth={1.5}
              />
            </g>
          )}

          <text x={padL} y={H - 5} fontSize={9} fill="#64748B">
            {aligned[0].d.slice(2)}
          </text>
          <text x={W - padR} y={H - 5} textAnchor="end" fontSize={9} fill="#64748B">
            {aligned[n - 1].d.slice(2)}
          </text>
        </svg>
      )}

      {/* 기간별 수익률 표 (1M / 3M / 6M / 1Y) */}
      {full1y.length >= 25 && (
        <div className="border-t border-slate-100 pt-2.5">
          <div className="grid grid-cols-5 text-center text-[10.5px] gap-1">
            <div className="text-left font-bold text-slate-500">기간 수익률</div>
            {[
              { label: "1개월", days: 21 },
              { label: "3개월", days: 63 },
              { label: "6개월", days: 126 },
              { label: "1년", days: 245 },
            ].map((col) => {
              const r = calcRetOverDays(full1y, col.days);
              const br = bench1y.length >= 25 ? calcRetOverDays(bench1y, col.days) : null;
              return (
                <div key={col.label} className="bg-[#F8FAFC] rounded-lg py-1.5 px-1">
                  <div className="text-[9.5px] text-slate-400">{col.label}</div>
                  <div className={`font-extrabold mt-0.5 ${trendColor(r || 0)}`}>
                    {r !== null ? `${r >= 0 ? "+" : ""}${r.toFixed(1)}%` : "-"}
                  </div>
                  {r !== null && br !== null && (
                    <div className="text-[9px] text-slate-500">
                      {r - br >= 0 ? "+" : ""}
                      {(r - br).toFixed(1)}%p
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function MultiReturnChart({
  items,
  onRemove,
}: {
  items: { ticker: string; name: string }[];
  onRemove?: (ticker: string) => void;
}) {
  const [range, setRange] = useState<"1mo" | "3mo" | "6mo" | "1y">("3mo");
  const [seriesMap, setSeriesMap] = useState<Record<string, Point[]>>({});
  const [loading, setLoading] = useState(false);

  const keyStr = items.map((x) => x.ticker).join(",");

  useEffect(() => {
    if (items.length === 0) return;
    let alive = true;
    setLoading(true);
    Promise.all(items.map((it) => api.getStockChart(it.ticker, range, "1d")))
      .then((resList) => {
        if (!alive) return;
        const next: Record<string, Point[]> = {};
        items.forEach((it, idx) => {
          next[it.ticker] = resList[idx]?.points || [];
        });
        setSeriesMap(next);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyStr, range]);

  const normalized = useMemo(() => {
    return items.map((it, idx) => {
      const pts = seriesMap[it.ticker] || [];
      const base = pts[0]?.c || 1;
      const pctPts = pts.map((p) => ({ d: p.d, pct: ((p.c / base) - 1) * 100 }));
      const lastPct = pctPts.length ? pctPts[pctPts.length - 1].pct : null;
      return { ...it, color: MULTI_COLORS[idx % MULTI_COLORS.length], pctPts, lastPct };
    });
  }, [items, seriesMap]);

  if (items.length === 0) return null;

  const allPcts = normalized.flatMap((s) => s.pctPts.map((p) => p.pct));
  const yMin = allPcts.length ? Math.min(...allPcts, -1) - 1.5 : -5;
  const yMax = allPcts.length ? Math.max(...allPcts, 1) + 1.5 : 5;
  const maxLen = Math.max(2, ...normalized.map((s) => s.pctPts.length));

  const W = 360;
  const H = 165;
  const padL = 36;
  const padR = 12;
  const padT = 12;
  const padB = 20;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const yOf = (v: number) =>
    padT + plotH - ((v - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  return (
    <div className="bg-[#F2F5FA] rounded-2xl p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-extrabold text-[#102C6B]">
          수익률 곡선 비교 ({items.length}/6)
        </span>
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-white">
          {(["1mo", "3mo", "6mo", "1y"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-2 py-0.5 text-[10.5px] font-bold rounded ${
                range === r ? "bg-[#102C6B] text-white" : "text-slate-500"
              }`}
            >
              {r === "1mo" ? "1개월" : r === "3mo" ? "3개월" : r === "6mo" ? "6개월" : "1년"}
            </button>
          ))}
        </div>
      </div>

      {/* 범례 칩 */}
      <div className="flex flex-wrap gap-1.5">
        {normalized.map((s) => (
          <span
            key={s.ticker}
            className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-full px-2 py-0.5 text-[10.5px]"
          >
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
            <span className="font-bold text-slate-800 max-w-[96px] truncate">{s.name}</span>
            {s.lastPct !== null && (
              <span className={`font-extrabold ${trendColor(s.lastPct)}`}>
                {s.lastPct >= 0 ? "+" : ""}
                {s.lastPct.toFixed(1)}%
              </span>
            )}
            {onRemove && (
              <button
                onClick={() => onRemove(s.ticker)}
                className="text-slate-400 hover:text-slate-700 ml-0.5"
              >
                ×
              </button>
            )}
          </span>
        ))}
      </div>

      {loading ? (
        <div className="h-36 flex items-center justify-center text-xs text-slate-400">
          비교 곡선을 불러오는 중...
        </div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto bg-white rounded-xl border border-slate-200/70">
          {[0, 0.5, 1].map((f, i) => {
            const val = yMin + (yMax - yMin) * f;
            const y = yOf(val);
            return (
              <g key={i}>
                <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#E2E8F0" strokeWidth={1} />
                <text x={padL - 4} y={y + 3} textAnchor="end" fontSize={8.5} fill="#94A3B8">
                  {val >= 0 ? "+" : ""}
                  {Math.round(val)}%
                </text>
              </g>
            );
          })}
          {yMin < 0 && yMax > 0 && (
            <line
              x1={padL}
              x2={W - padR}
              y1={yOf(0)}
              y2={yOf(0)}
              stroke="#94A3B8"
              strokeDasharray="3 3"
            />
          )}
          {normalized.map((s) => {
            if (s.pctPts.length < 2) return null;
            const dStr = s.pctPts
              .map((p, i) => {
                const x = padL + (i / Math.max(1, s.pctPts.length - 1)) * plotW;
                return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${yOf(p.pct).toFixed(1)}`;
              })
              .join(" ");
            return (
              <path
                key={s.ticker}
                d={dStr}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
              />
            );
          })}
          {maxLen >= 2 && normalized[0]?.pctPts?.length >= 2 && (
            <>
              <text x={padL} y={H - 5} fontSize={8.5} fill="#64748B">
                {normalized[0].pctPts[0].d.slice(2)}
              </text>
              <text x={W - padR} y={H - 5} textAnchor="end" fontSize={8.5} fill="#64748B">
                {normalized[0].pctPts[normalized[0].pctPts.length - 1].d.slice(2)}
              </text>
            </>
          )}
        </svg>
      )}
    </div>
  );
}
