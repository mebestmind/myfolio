"use client";

import { useState, useMemo } from "react";

interface SeriesPoint {
  ym: string;
  actual: number;
  fair: number;
  p1: number;
  m1: number;
  p2: number;
  m2: number;
  sigma: number;
}

interface MacroModelItem {
  key: string;
  short: string;
  name: string;
  subtitle: string;
  sigma: number;
  fair_value: number;
  diff_pct: number;
  as_of: string;
  sensitivity_line?: string;
  recent_trail?: string;
  series?: SeriesPoint[];
}

interface MacroModelChartsProps {
  models: MacroModelItem[];
  indexLabel: string;
}

type ViewMode = "index" | "sigma";
type RangeKey = "2y" | "3y" | "5y" | "all";

const RANGES: { key: RangeKey; label: string; months: number | null }[] = [
  { key: "2y", label: "2년", months: 24 },
  { key: "3y", label: "3년", months: 36 },
  { key: "5y", label: "5년", months: 60 },
  { key: "all", label: "전체", months: null },
];

const BEAR_WINDOWS = [
  { start: "2008-01", end: "2009-03", label: "2008" },
  { start: "2020-02", end: "2020-04", label: "2020" },
  { start: "2022-01", end: "2022-10", label: "2022" },
];

const CIRCLED = ["①", "②", "③"];

function formatAxisNum(v: number): string {
  if (Math.abs(v) >= 1000) {
    const k = v / 1000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  }
  return String(Math.round(v));
}

function SingleModelChart({
  model,
  orderIdx,
  mode,
  rangeMonths,
}: {
  model: MacroModelItem;
  orderIdx: number;
  mode: ViewMode;
  rangeMonths: number | null;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const data = useMemo(() => {
    const raw = model.series || [];
    if (!rangeMonths || raw.length <= rangeMonths) return raw;
    return raw.slice(-rangeMonths);
  }, [model.series, rangeMonths]);

  if (data.length < 3) return null;

  const W = 360;
  const H = 188;
  const padL = 34;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const n = data.length;
  const xOf = (i: number) => padL + (i / Math.max(1, n - 1)) * plotW;

  // Y range
  let yMin = -2.6;
  let yMax = 2.6;
  if (mode === "index") {
    const lows = data.map((d) => Math.min(d.actual, d.m2));
    const highs = data.map((d) => Math.max(d.actual, d.p2));
    const rawMin = Math.min(...lows);
    const rawMax = Math.max(...highs);
    const pad = (rawMax - rawMin) * 0.06 || 100;
    yMin = Math.max(0, rawMin - pad);
    yMax = rawMax + pad;
  } else {
    const sigs = data.map((d) => d.sigma);
    yMin = Math.min(-2.5, Math.min(...sigs) - 0.3);
    yMax = Math.max(2.5, Math.max(...sigs) + 0.3);
  }

  const yOf = (v: number) =>
    padT + plotH - ((v - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  // Y grid ticks
  const yTicks = useMemo(() => {
    if (mode === "sigma") return [-2, -1, 0, 1, 2];
    const span = yMax - yMin;
    const rawStep = span / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, rawStep))));
    const nice = [1, 2, 2.5, 5, 10].find((m) => m * mag >= rawStep) || 10;
    const step = nice * mag;
    const first = Math.ceil(yMin / step) * step;
    const out: number[] = [];
    for (let v = first; v <= yMax; v += step) out.push(v);
    return out;
  }, [mode, yMin, yMax]);

  // X year ticks
  const yearTicks = useMemo(() => {
    const out: { idx: number; label: string }[] = [];
    const seen = new Set<string>();
    const stride = n > 120 ? 3 : n > 72 ? 2 : 1;
    data.forEach((d, i) => {
      const yr = d.ym.slice(0, 4);
      const mo = d.ym.slice(5, 7);
      if ((mo === "01" || i === 0) && !seen.has(yr)) {
        seen.add(yr);
        if (Number(yr) % stride === 0 || i === 0) {
          out.push({ idx: i, label: yr.slice(2) });
        }
      }
    });
    return out;
  }, [data, n]);

  // Polygon builders for ±2σ and ±1σ bands in index mode
  const bandPath = (upperKey: "p2" | "p1", lowerKey: "m2" | "m1") => {
    const top = data.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d[upperKey]).toFixed(1)}`).join(" ");
    const bot = [...data]
      .reverse()
      .map((d, ri) => `${xOf(n - 1 - ri).toFixed(1)},${yOf(d[lowerKey]).toFixed(1)}`)
      .join(" ");
    return `${top} ${bot}`;
  };

  const linePath = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");

  const last = data[n - 1];
  const activePt = hoverIdx !== null ? data[hoverIdx] : null;

  const handlePointer = (clientX: number, rect: DOMRect) => {
    const relX = ((clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(padL, Math.min(W - padR, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (n - 1));
    setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
  };

  return (
    <div className="pt-3 first:pt-0 space-y-1.5">
      {/* 모델 제목 + 최신 σ */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <span className="text-xs font-extrabold text-slate-900">
            {CIRCLED[orderIdx] || "•"} {model.name} 모형
          </span>
          <span className="text-[11px] text-slate-400 ml-1.5">{model.subtitle}</span>
        </div>
        <span className="text-xs font-extrabold text-slate-900 shrink-0">
          {model.sigma >= 0 ? "+" : ""}
          {model.sigma.toFixed(2)}σ
        </span>
      </div>

      {/* 민감도 & 균형 복귀 t */}
      {model.sensitivity_line && (
        <p className="text-[10.5px] text-slate-500 leading-snug">{model.sensitivity_line}</p>
      )}

      {/* 호버/터치 시 선택 시점 정보 바 */}
      {activePt && (
        <div className="flex items-center justify-between bg-[#111E32] text-white rounded-lg px-2.5 py-1 text-[10.5px]">
          <span className="font-bold">{activePt.ym.replace("-", ".")}</span>
          <span>
            실제 <b>{activePt.actual.toLocaleString()}</b> · 적정{" "}
            <b>{activePt.fair.toLocaleString()}</b> ·{" "}
            <b>
              {activePt.sigma >= 0 ? "+" : ""}
              {activePt.sigma.toFixed(2)}σ
            </b>
          </span>
        </div>
      )}

      {/* SVG 차트 */}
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
        {/* 약세장/침체기 하이라이트 구간 */}
        {BEAR_WINDOWS.map((bw) => {
          const i0 = data.findIndex((d) => d.ym >= bw.start);
          let i1 = -1;
          for (let i = n - 1; i >= 0; i--) {
            if (data[i].ym <= bw.end) {
              i1 = i;
              break;
            }
          }
          if (i0 === -1 || i1 === -1 || i1 <= i0) return null;
          const bx = xOf(i0);
          const bwWidth = Math.max(4, xOf(i1) - bx);
          return (
            <g key={bw.label}>
              <rect
                x={bx}
                y={padT}
                width={bwWidth}
                height={plotH}
                fill="#FEE2E2"
                fillOpacity={0.55}
              />
              <text
                x={bx + bwWidth / 2}
                y={padT + plotH - 5}
                textAnchor="middle"
                fontSize={9}
                fontWeight={700}
                fill="#E5A5A5"
              >
                {bw.label}
              </text>
            </g>
          );
        })}

        {/* ±2σ / ±1σ 음영 밴드 */}
        {mode === "index" ? (
          <>
            <polygon points={bandPath("p2", "m2")} fill="#E2E8F0" fillOpacity={0.45} />
            <polygon points={bandPath("p1", "m1")} fill="#CBD5E1" fillOpacity={0.42} />
          </>
        ) : (
          <>
            <rect
              x={padL}
              y={yOf(2)}
              width={plotW}
              height={Math.max(0, yOf(-2) - yOf(2))}
              fill="#E2E8F0"
              fillOpacity={0.45}
            />
            <rect
              x={padL}
              y={yOf(1)}
              width={plotW}
              height={Math.max(0, yOf(-1) - yOf(1))}
              fill="#CBD5E1"
              fillOpacity={0.42}
            />
          </>
        )}

        {/* 수평 그리드 + Y축 라벨 */}
        {yTicks.map((t) => {
          const y = yOf(t);
          if (y < padT - 2 || y > padT + plotH + 2) return null;
          return (
            <g key={t}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke={mode === "sigma" && t === 0 ? "#64748B" : "#E2E8F0"}
                strokeDasharray={mode === "sigma" && t === 0 ? "4 3" : undefined}
                strokeWidth={1}
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                fontSize={9}
                fill="#94A3B8"
              >
                {mode === "sigma" ? `${t > 0 ? "+" : ""}${t}σ` : formatAxisNum(t)}
              </text>
            </g>
          );
        })}

        {/* X축 연도 라벨 */}
        {yearTicks.map((yt) => (
          <text
            key={yt.idx}
            x={xOf(yt.idx)}
            y={H - 5}
            textAnchor="middle"
            fontSize={9.5}
            fill="#64748B"
          >
            {yt.label}
          </text>
        ))}

        {/* 적정 지수 점선 (지수 모드) */}
        {mode === "index" && (
          <path
            d={linePath(data.map((d) => d.fair))}
            fill="none"
            stroke="#64748B"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
        )}

        {/* 실제 지수 또는 σ 실선 */}
        <path
          d={linePath(data.map((d) => (mode === "index" ? d.actual : d.sigma)))}
          fill="none"
          stroke="#111E32"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* 최신 포인트 점 */}
        <circle
          cx={xOf(n - 1)}
          cy={yOf(mode === "index" ? last.actual : last.sigma)}
          r={4}
          fill="#111E32"
        />

        {/* 호버 크로스헤어 */}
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
              cy={yOf(mode === "index" ? activePt.actual : activePt.sigma)}
              r={4}
              fill="#2557D6"
              stroke="#FFFFFF"
              strokeWidth={1.5}
            />
          </g>
        )}
      </svg>

      {/* 최근 4개월 σ 추이 */}
      {model.recent_trail && (
        <p className="text-[10.5px] text-slate-500">
          최근 σ: <span className="font-semibold text-slate-700">{model.recent_trail}</span>
        </p>
      )}
    </div>
  );
}

export default function MacroModelCharts({ models, indexLabel }: MacroModelChartsProps) {
  const [mode, setMode] = useState<ViewMode>("index");
  const [range, setRange] = useState<RangeKey>("5y");

  const hasSeries = models.some((m) => (m.series?.length || 0) >= 3);
  if (!hasSeries) return null;

  const activeRange = RANGES.find((r) => r.key === range) || RANGES[2];

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
      {/* 상단 컨트롤 바 (지수로 보기 | σ로 보기 + 2년/3년/5년/전체) */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
          <button
            onClick={() => setMode("index")}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition ${
              mode === "index"
                ? "bg-white text-slate-900 shadow-sm border border-slate-200"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            지수로 보기
          </button>
          <button
            onClick={() => setMode("sigma")}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition ${
              mode === "sigma"
                ? "bg-white text-slate-900 shadow-sm border border-slate-200"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            σ로 보기
          </button>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`px-2 py-1 text-[11px] font-bold rounded-md transition ${
                range === r.key
                  ? "bg-white text-[#102C6B] shadow-sm border border-slate-300"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* 범례 */}
      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span>{indexLabel} 3모형 역사적 밴드 (터치/드래그로 시점별 조회)</span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="flex items-center gap-1">
            <span className="inline-block w-3 h-0.5 bg-[#111E32]" />
            실제
          </span>
          {mode === "index" && (
            <span className="flex items-center gap-1">
              <span className="inline-block w-3 h-0.5 border-t border-dashed border-slate-500" />
              적정
            </span>
          )}
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2 bg-slate-200 rounded-sm" />
            ±1·2σ
          </span>
        </div>
      </div>

      {/* 3개 모형 차트 */}
      <div className="divide-y divide-slate-100 space-y-3">
        {models.map((m, idx) => (
          <SingleModelChart
            key={m.key}
            model={m}
            orderIdx={idx}
            mode={mode}
            rangeMonths={activeRange.months}
          />
        ))}
      </div>
    </div>
  );
}
