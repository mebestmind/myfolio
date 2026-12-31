"use client";

import { useState, useEffect } from "react";
import { X, Search } from "lucide-react";
import { api } from "@/lib/api";

interface StrategyTargetModalProps {
  open: boolean;
  portfolioId: number;
  portfolioKind: "GROWTH" | "DIVIDEND" | "SHORT_TERM" | "PENSION";
  editingTarget: any | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function StrategyTargetModal({
  open,
  portfolioId,
  portfolioKind,
  editingTarget,
  onClose,
  onSaved,
}: StrategyTargetModalProps) {
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);

  const [groupName, setGroupName] = useState("");
  const [ticker, setTicker] = useState("");
  const [name, setName] = useState("");
  const [market, setMarket] = useState("KR");
  const [targetWeight, setTargetWeight] = useState("20");
  const [entryPrice, setEntryPrice] = useState("0");
  const [dividendYield, setDividendYield] = useState("0");
  const [dividendMonths, setDividendMonths] = useState("1,2,3,4,5,6,7,8,9,10,11,12");
  const [thesis, setThesis] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSearchQ("");
    setSearchResults([]);
    if (editingTarget) {
      setGroupName(editingTarget.group_name || "핵심");
      setTicker(editingTarget.ticker || "");
      setName(editingTarget.name || "");
      setMarket(editingTarget.market || "KR");
      setTargetWeight(String(editingTarget.target_weight ?? 20));
      setEntryPrice(String(editingTarget.entry_price ?? 0));
      setDividendYield(String(editingTarget.dividend_yield ?? 0));
      setDividendMonths(editingTarget.dividend_months || "1,2,3,4,5,6,7,8,9,10,11,12");
      setThesis(editingTarget.thesis || "");
    } else {
      setGroupName(
        portfolioKind === "DIVIDEND"
          ? "월배당 ETF"
          : portfolioKind === "PENSION"
          ? "위험자산"
          : portfolioKind === "SHORT_TERM"
          ? "단기 모멘텀"
          : "핵심 성장"
      );
      setTicker("");
      setName("");
      setMarket("KR");
      setTargetWeight("20");
      setEntryPrice("0");
      setDividendYield(portfolioKind === "DIVIDEND" ? "8.0" : "1.0");
      setDividendMonths(
        portfolioKind === "DIVIDEND" ? "1,2,3,4,5,6,7,8,9,10,11,12" : "3,6,9,12"
      );
      setThesis("");
    }
  }, [open, editingTarget, portfolioKind]);

  if (!open) return null;

  const handleSearch = async (q: string) => {
    setSearchQ(q);
    if (!q.trim()) {
      setSearchResults([]);
      return;
    }
    try {
      const res = await api.searchSymbols(q);
      setSearchResults(res.results || []);
    } catch {
      setSearchResults([]);
    }
  };

  const selectSymbol = async (item: any) => {
    setTicker(item.ticker);
    setName(item.name);
    setMarket(item.market);
    if (!editingTarget) setGroupName(item.sector || groupName);
    setSearchQ(item.name);
    setSearchResults([]);
    try {
      const q = await api.getQuote(item.ticker);
      if (q && q.price > 0) {
        setEntryPrice(String(q.price));
      }
    } catch {
      // 무시
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticker.trim() || !name.trim() || !targetWeight) return;
    setSaving(true);
    try {
      const payload = {
        group_name: groupName.trim() || "핵심",
        ticker: ticker.trim().toUpperCase(),
        name: name.trim(),
        market,
        target_weight: Number(targetWeight) || 10,
        entry_price: Number(entryPrice) || 0,
        dividend_yield: Number(dividendYield) || 0,
        dividend_months: dividendMonths.trim() || "1,2,3,4,5,6,7,8,9,10,11,12",
        thesis: thesis.trim(),
      };
      if (editingTarget) {
        await api.updateStrategyTarget(editingTarget.id, payload);
      } else {
        await api.createStrategyTarget(portfolioId, payload);
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
      <div className="w-full max-w-[480px] bg-white rounded-t-3xl p-5 max-h-[88vh] overflow-y-auto shadow-2xl">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">
            {editingTarget ? "전략 종목 수정" : "전략 포트폴리오 종목 추가"}
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {!editingTarget && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">종목 빠른 검색</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  value={searchQ}
                  onChange={(e) => handleSearch(e.target.value)}
                  placeholder="예: 삼성전자, NVDA, SCHD, TIGER"
                  className="w-full border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
              {searchQ.trim() && searchResults.length === 0 && (
                <div className="mt-1.5 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 flex items-center justify-between gap-2">
                  <span>목록에 없는 종목은 아래 티커·종목명에 직접 입력해 추가할 수 있어요.</span>
                  <button
                    type="button"
                    onClick={() => {
                      const raw = searchQ.trim();
                      if (/^\d{6}$/.test(raw)) {
                        setTicker(`${raw}.KS`);
                        setMarket("KR");
                      } else if (/^[A-Za-z.-]{1,8}$/.test(raw)) {
                        setTicker(raw.toUpperCase());
                        setMarket("US");
                      } else {
                        setName(raw);
                      }
                    }}
                    className="shrink-0 px-2 py-1 rounded-lg bg-[#2557D6] text-white font-bold text-[10.5px]"
                  >
                    아래에 채우기
                  </button>
                </div>
              )}
              {searchResults.length > 0 && (
                <div className="mt-1 border border-slate-200 rounded-xl bg-white max-h-36 overflow-y-auto divide-y divide-slate-100 shadow">
                  {searchResults.map((r) => (
                    <button
                      type="button"
                      key={r.ticker}
                      onClick={() => selectSymbol(r)}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 flex justify-between text-xs"
                    >
                      <span className="font-semibold text-slate-800">{r.name}</span>
                      <span className="text-slate-500">
                        {r.ticker} · {r.market}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">티커/종목코드</label>
              <input
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                placeholder="005930.KS 또는 NVDA"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">종목명</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="삼성전자"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">카테고리</label>
              <input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="AI 반도체"
                className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">시장</label>
              <select
                value={market}
                onChange={(e) => setMarket(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white"
              >
                <option value="KR">국내 (KRW)</option>
                <option value="US">미국 (USD)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">목표 비중 (%)</label>
              <input
                type="number"
                step="0.1"
                value={targetWeight}
                onChange={(e) => setTargetWeight(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                기준가 ({market === "US" ? "$" : "원"}) · 자동입력
              </label>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                placeholder="종목 선택 시 현재가 자동 입력"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">연 배당률 (%)</label>
              <input
                type="number"
                step="0.1"
                value={dividendYield}
                onChange={(e) => setDividendYield(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>

          {portfolioKind === "DIVIDEND" && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                배당 지급월 (콤마 구분)
              </label>
              <input
                value={dividendMonths}
                onChange={(e) => setDividendMonths(e.target.value)}
                placeholder="1,2,3,4,5,6,7,8,9,10,11,12 또는 3,6,9,12"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">한 줄 투자 포인트</label>
            <input
              value={thesis}
              onChange={(e) => setThesis(e.target.value)}
              placeholder="예: AI GPU 1위, 장기 적립 핵심 종목"
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-[#2557D6] text-white text-sm font-bold"
            >
              {saving ? "저장 중..." : editingTarget ? "수정 저장" : "종목 추가"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
