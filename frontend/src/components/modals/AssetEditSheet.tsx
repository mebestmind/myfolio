"use client";

import { useState } from "react";
import { X, Camera, Building2, PlusCircle, Landmark, Search, Download, Upload } from "lucide-react";
import { api } from "@/lib/api";

interface AssetEditSheetProps {
  open: boolean;
  accounts: any[];
  onClose: () => void;
  onSaved: () => void;
  onOpenOcr: () => void;
}

type Mode = "menu" | "account" | "holding" | "other";

export default function AssetEditSheet({
  open,
  accounts,
  onClose,
  onSaved,
  onOpenOcr,
}: AssetEditSheetProps) {
  const [mode, setMode] = useState<Mode>("menu");
  const [saving, setSaving] = useState(false);

  // 계좌 폼
  const [accName, setAccName] = useState("");
  const [accBroker, setAccBroker] = useState("미래에셋증권");
  const [accCategory, setAccCategory] = useState("직투");
  const [accOwner, setAccOwner] = useState("본인");
  const [accCashKrw, setAccCashKrw] = useState("0");

  // 종목 폼
  const [accountId, setAccountId] = useState<number>(accounts[0]?.id || 1);
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [ticker, setTicker] = useState("");
  const [holdingName, setHoldingName] = useState("");
  const [market, setMarket] = useState("KR");
  const [assetType, setAssetType] = useState("STOCK");
  const [sector, setSector] = useState("반도체");
  const [quantity, setQuantity] = useState("");
  const [avgPrice, setAvgPrice] = useState("");
  const [currency, setCurrency] = useState("KRW");
  const [divYield, setDivYield] = useState("0");

  // 기타 자산 폼
  const [otherCategory, setOtherCategory] = useState("CASH");
  const [otherName, setOtherName] = useState("");
  const [otherAmount, setOtherAmount] = useState("");
  const [otherSub, setOtherSub] = useState("");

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

  const selectSymbol = (item: any) => {
    setTicker(item.ticker);
    setHoldingName(item.name);
    setMarket(item.market);
    setAssetType(item.asset_type);
    setCurrency(item.currency);
    setSector(item.sector || "기타");
    setSearchResults([]);
    setSearchQ(item.name);
  };

  const submitAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    setSaving(true);
    try {
      await api.createAccount({
        name: accName.trim(),
        broker: accBroker,
        category: accCategory,
        owner: accOwner,
        cash_krw: Number(accCashKrw) || 0,
      });
      setAccName("");
      setMode("menu");
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const submitHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticker.trim() || !holdingName.trim() || !quantity || !avgPrice) return;
    setSaving(true);
    try {
      await api.createHolding({
        account_id: Number(accountId) || accounts[0]?.id,
        ticker: ticker.trim().toUpperCase(),
        name: holdingName.trim(),
        market,
        asset_type: assetType,
        sector,
        quantity: Number(quantity),
        avg_price: Number(avgPrice),
        currency,
        dividend_yield: Number(divYield) || 0,
      });
      setTicker("");
      setHoldingName("");
      setQuantity("");
      setAvgPrice("");
      setMode("menu");
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const submitOther = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otherName.trim() || !otherAmount) return;
    setSaving(true);
    try {
      await api.createOtherAsset({
        category: otherCategory,
        name: otherName.trim(),
        amount_krw: Number(otherAmount) * 10_000, // 만 원 단위 입력
        subtitle: otherSub.trim(),
      });
      setOtherName("");
      setOtherAmount("");
      setOtherSub("");
      setMode("menu");
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
      <div className="w-full max-w-[480px] bg-white rounded-t-3xl p-5 max-h-[88vh] overflow-y-auto shadow-2xl">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-4" />

        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900">
            {mode === "menu" && "무엇을 고칠까요?"}
            {mode === "account" && "증권·연금 계좌 추가"}
            {mode === "holding" && "보유 종목 추가"}
            {mode === "other" && "부동산 · 예금 · 대출 · 금 추가"}
          </h2>
          <button
            onClick={() => {
              setMode("menu");
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-[#2557D6] text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === "menu" && (
          <div className="space-y-3">
            {/* 레퍼런스 IMG_2293 파란색 OCR 배너 */}
            <button
              onClick={() => {
                onClose();
                onOpenOcr();
              }}
              className="w-full text-left bg-[#2557D6] text-white rounded-2xl p-4 flex items-center justify-between shadow-sm hover:bg-[#1E469C] transition"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-[15px]">증권사 앱 캡처로 업데이트</div>
                  <div className="text-xs text-blue-100 mt-0.5">
                    미래에셋·메리츠 잔고 화면만 올리면 종목·수량·평단가 자동 반영
                  </div>
                </div>
              </div>
              <span className="text-lg font-bold">›</span>
            </button>

            <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
              <button
                onClick={() => {
                  setAccountId(accounts[0]?.id || 1);
                  setMode("holding");
                }}
                className="w-full p-3.5 flex items-center justify-between hover:bg-slate-50 text-left"
              >
                <div className="flex items-center gap-3">
                  <PlusCircle className="w-5 h-5 text-[#2557D6]" />
                  <div>
                    <div className="font-semibold text-sm text-slate-900">보유 종목 직접 추가</div>
                    <div className="text-xs text-slate-500">국내/미국 주식·ETF 수량 및 평단가 입력</div>
                  </div>
                </div>
                <span className="text-slate-400">›</span>
              </button>

              <button
                onClick={() => setMode("account")}
                className="w-full p-3.5 flex items-center justify-between hover:bg-slate-50 text-left"
              >
                <div className="flex items-center gap-3">
                  <Building2 className="w-5 h-5 text-[#0D9488]" />
                  <div>
                    <div className="font-semibold text-sm text-slate-900">증권 · 연금 · 가족 계좌 추가</div>
                    <div className="text-xs text-slate-500">미래에셋·메리츠 직투, 연금저축, IRP, ISA, 배우자/자녀</div>
                  </div>
                </div>
                <span className="text-slate-400">›</span>
              </button>

              <button
                onClick={() => setMode("other")}
                className="w-full p-3.5 flex items-center justify-between hover:bg-slate-50 text-left"
              >
                <div className="flex items-center gap-3">
                  <Landmark className="w-5 h-5 text-indigo-600" />
                  <div>
                    <div className="font-semibold text-sm text-slate-900">부동산 · 예금 · 대출 · 금</div>
                    <div className="text-xs text-slate-500">사는 집, 파킹통장, 대출, KRX 금현물 등록</div>
                  </div>
                </div>
                <span className="text-slate-400">›</span>
              </button>
            </div>

            {/* PC ↔ 스마트폰 데이터 백업 / 복원 */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => {
                  const blob = new Blob([api.exportBackupJson()], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `myfolio-backup-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>데이터 백업</span>
              </button>
              <label className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>백업 복원</span>
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      api.importBackupJson(text);
                      alert("백업 데이터가 복원되었습니다!");
                      onSaved();
                      onClose();
                    } catch (err: any) {
                      alert(err?.message || "복원에 실패했습니다.");
                    }
                  }}
                />
              </label>
            </div>
          </div>
        )}

        {mode === "account" && (
          <form onSubmit={submitAccount} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">계좌 별칭</label>
              <input
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="예: 메리츠 Super365 직투"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">증권사</label>
                <select
                  value={accBroker}
                  onChange={(e) => setAccBroker(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white"
                >
                  <option>미래에셋증권</option>
                  <option>메리츠증권</option>
                  <option>한국투자증권</option>
                  <option>키움증권</option>
                  <option>토스증권</option>
                  <option>삼성증권</option>
                  <option>기타</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">계좌 유형</label>
                <select
                  value={accCategory}
                  onChange={(e) => setAccCategory(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white"
                >
                  <option>직투</option>
                  <option>해외주식</option>
                  <option>연금저축</option>
                  <option>IRP</option>
                  <option>ISA</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">소유자</label>
                <select
                  value={accOwner}
                  onChange={(e) => setAccOwner(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white"
                >
                  <option>본인</option>
                  <option>배우자</option>
                  <option>자녀</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">예수금 (원)</label>
                <input
                  type="number"
                  value={accCashKrw}
                  onChange={(e) => setAccCashKrw(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMode("menu")}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600"
              >
                뒤로
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-[#2557D6] text-white text-sm font-semibold"
              >
                {saving ? "저장 중..." : "계좌 등록"}
              </button>
            </div>
          </form>
        )}

        {mode === "holding" && (
          <form onSubmit={submitHolding} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">계좌 선택</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.broker})
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <label className="block text-xs font-semibold text-slate-600 mb-1">종목 빠른 검색</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  value={searchQ}
                  onChange={(e) => handleSearch(e.target.value)}
                  placeholder="예: 삼성전자, NVDA, TIGER 미국S&P500"
                  className="w-full border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
              {searchResults.length > 0 && (
                <div className="mt-1 border border-slate-200 rounded-xl bg-white max-h-40 overflow-y-auto divide-y divide-slate-100 shadow-md">
                  {searchResults.map((r) => (
                    <button
                      type="button"
                      key={r.ticker}
                      onClick={() => selectSymbol(r)}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between text-xs"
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
                  value={holdingName}
                  onChange={(e) => setHoldingName(e.target.value)}
                  placeholder="삼성전자"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">보유 수량</label>
                <input
                  type="number"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="100"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  평단가 ({currency})
                </label>
                <input
                  type="number"
                  step="any"
                  value={avgPrice}
                  onChange={(e) => setAvgPrice(e.target.value)}
                  placeholder={currency === "USD" ? "135.5" : "72000"}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">연배당(%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={divYield}
                  onChange={(e) => setDivYield(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <select
                value={market}
                onChange={(e) => {
                  setMarket(e.target.value);
                  setCurrency(e.target.value === "US" ? "USD" : "KRW");
                }}
                className="border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white"
              >
                <option value="KR">국내 (KRW)</option>
                <option value="US">미국 (USD)</option>
              </select>
              <select
                value={assetType}
                onChange={(e) => setAssetType(e.target.value)}
                className="border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white"
              >
                <option value="STOCK">개별주</option>
                <option value="ETF">ETF</option>
              </select>
              <input
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                placeholder="섹터 (반도체 등)"
                className="border border-slate-200 rounded-xl px-2.5 py-2 text-xs"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMode("menu")}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600"
              >
                뒤로
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-[#2557D6] text-white text-sm font-semibold"
              >
                {saving ? "저장 중..." : "종목 추가"}
              </button>
            </div>
          </form>
        )}

        {mode === "other" && (
          <form onSubmit={submitOther} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">유형</label>
              <select
                value={otherCategory}
                onChange={(e) => setOtherCategory(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white"
              >
                <option value="CASH">예금 · 현금</option>
                <option value="REAL_ESTATE">부동산</option>
                <option value="GOLD">금 (KRX 금현물/실물)</option>
                <option value="LOAN">대출 (부채)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">항목명</label>
              <input
                value={otherName}
                onChange={(e) => setOtherName(e.target.value)}
                placeholder="예: 토스 파킹통장, 전세자금대출"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">금액 (만 원 단위)</label>
              <input
                type="number"
                value={otherAmount}
                onChange={(e) => setOtherAmount(e.target.value)}
                placeholder="예: 5000 (= 5,000만 원)"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">메모 (선택)</label>
              <input
                value={otherSub}
                onChange={(e) => setOtherSub(e.target.value)}
                placeholder="예: 연 3.2%, 만기 2027년"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMode("menu")}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600"
              >
                뒤로
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-[#2557D6] text-white text-sm font-semibold"
              >
                {saving ? "저장 중..." : "자산 등록"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
