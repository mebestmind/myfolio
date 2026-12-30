"use client";

import { useState, useEffect } from "react";
import { X, Calculator } from "lucide-react";
import { api } from "@/lib/api";
import { formatPrice, formatPct, trendColor } from "@/lib/format";

interface WaterDownModalProps {
  holding: any | null;
  onClose: () => void;
}

export default function WaterDownModal({ holding, onClose }: WaterDownModalProps) {
  const [addAmount, setAddAmount] = useState("1000000");
  const [targetAvg, setTargetAvg] = useState("");
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    if (!holding) return;
    const avg = holding.avg_price ?? (holding.total_cost_krw / Math.max(1, holding.total_quantity));
    const curr = holding.current_price;
    const defaultAdd = holding.currency === "USD" ? "1000" : "1000000";
    setAddAmount(defaultAdd);
    if (curr < avg) {
      setTargetAvg(String(Math.round(((avg + curr) / 2) * 100) / 100));
    } else {
      setTargetAvg("");
    }
  }, [holding]);

  useEffect(() => {
    if (!holding) return;
    const qty = holding.quantity ?? holding.total_quantity;
    const avg = holding.avg_price ?? (holding.total_cost_krw / Math.max(1, qty));
    const curr = holding.current_price;

    const timer = setTimeout(async () => {
      try {
        const res = await api.calcWaterDown({
          current_qty: qty,
          current_avg_price: avg,
          current_price: curr,
          add_amount: Number(addAmount) > 0 ? Number(addAmount) : undefined,
          target_avg_price: Number(targetAvg) > 0 ? Number(targetAvg) : undefined,
        });
        setResult(res);
      } catch {
        setResult(null);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [holding, addAmount, targetAvg]);

  if (!holding) return null;

  const qty = holding.quantity ?? holding.total_quantity;
  const avg = holding.avg_price ?? (holding.total_cost_krw / Math.max(1, qty));
  const curr = holding.current_price;
  const currency = holding.currency || "KRW";

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
      <div className="w-full max-w-[480px] bg-white rounded-t-3xl p-5 max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#2557D6]" />
            <h2 className="text-base font-bold text-slate-900">물타기 · 평단가 탈출 계산기</h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[#F2F5FA] rounded-2xl p-3.5 mb-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-slate-900">{holding.name}</div>
              <div className="text-xs text-slate-500">
                보유 {qty.toLocaleString()}주 · 평단 {formatPrice(avg, currency)}
              </div>
            </div>
            <div className="text-right">
              <div className="font-bold text-slate-900">{formatPrice(curr, currency)}</div>
              <div className={`text-xs font-bold ${trendColor(result?.current_return_pct ?? holding.return_pct)}`}>
                {formatPct(result?.current_return_pct ?? holding.return_pct)}
              </div>
            </div>
          </div>
          {result?.break_even_gain_needed_pct > 0 && (
            <div className="mt-2 pt-2 border-t border-slate-200/80 text-xs text-slate-600 flex justify-between">
              <span>현재가 기준 본전 도달 필요 상승률</span>
              <span className="font-bold text-[#DC2626]">+{result.break_even_gain_needed_pct}%</span>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ① 추가 매수 금액 ({currency === "USD" ? "달러 $" : "원"})
            </label>
            <input
              type="number"
              value={addAmount}
              onChange={(e) => setAddAmount(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold"
            />
            {result?.after_buy && (
              <div className="mt-2 bg-blue-50/70 border border-blue-100 rounded-xl p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">예상 새 평단가</span>
                  <span className="font-bold text-[#16377E]">
                    {formatPrice(result.after_buy.new_avg_price, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">추가 수량 → 총 수량</span>
                  <span className="font-semibold text-slate-800">
                    +{result.after_buy.add_qty}주 → {result.after_buy.new_qty}주
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">물타기 후 수익률 (본전 필요)</span>
                  <span className={`font-bold ${trendColor(result.after_buy.new_return_pct)}`}>
                    {formatPct(result.after_buy.new_return_pct)} (+{result.after_buy.new_break_even_gain_pct}%)
                  </span>
                </div>
              </div>
            )}
          </div>

          {curr < avg && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ② 목표 평단가 역산 ({currency})
              </label>
              <input
                type="number"
                step="any"
                value={targetAvg}
                onChange={(e) => setTargetAvg(e.target.value)}
                placeholder="원하는 목표 평단가 입력"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold"
              />
              {result?.for_target_avg && (
                <div className="mt-2 bg-emerald-50/70 border border-emerald-100 rounded-xl p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-600">필요 추가 매수 수량</span>
                    <span className="font-bold text-emerald-800">
                      {result.for_target_avg.needed_qty.toLocaleString()}주
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">필요 자금</span>
                    <span className="font-bold text-emerald-800">
                      {formatPrice(result.for_target_avg.needed_amount, currency)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
