"use client";

import { useState } from "react";
import { X, Upload, CheckCircle2, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";

interface OcrUploadModalProps {
  open: boolean;
  accounts: any[];
  onClose: () => void;
  onApplied: () => void;
}

export default function OcrUploadModal({
  open,
  accounts,
  onClose,
  onApplied,
}: OcrUploadModalProps) {
  const [accountId, setAccountId] = useState<number>(accounts[0]?.id || 1);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [holdings, setHoldings] = useState<any[]>([]);
  const [applying, setApplying] = useState(false);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setMessage("");
    try {
      const res = await api.parseOcr(file);
      setHoldings(res.holdings || []);
      setMessage(res.message || "");
    } catch (err: any) {
      setMessage(err.message || "이미지 분석에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleApply = async () => {
    if (holdings.length === 0) return;
    setApplying(true);
    try {
      await api.applyOcr({
        account_id: Number(accountId) || accounts[0]?.id,
        replace_existing: replaceExisting,
        holdings,
      });
      setHoldings([]);
      setMessage("");
      onApplied();
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
      <div className="w-full max-w-[480px] bg-white rounded-t-3xl p-5 max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-slate-900">증권사 앱 캡처 OCR 업데이트</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500 mb-3">
          미래에셋(M-STOCK) 또는 메리츠증권 잔고 화면 캡처를 올리면 종목·수량·평단가를 자동으로 읽어옵니다.
        </p>

        <div className="mb-3">
          <label className="block text-xs font-semibold text-slate-600 mb-1">반영할 계좌</label>
          <select
            value={accountId}
            onChange={(e) => setAccountId(Number(e.target.value))}
            className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.broker})
              </option>
            ))}
          </select>
        </div>

        <label className="flex flex-col items-center justify-center border-2 border-dashed border-blue-200 bg-blue-50/50 rounded-2xl p-6 cursor-pointer hover:bg-blue-50 transition mb-3">
          <Upload className="w-7 h-7 text-[#2557D6] mb-2" />
          <span className="text-sm font-semibold text-[#16377E]">
            {loading ? "AI가 잔고 화면을 분석 중..." : "잔고 스크린샷 선택 (PNG / JPG)"}
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            종목명·보유수량·매입단가가 보이게 캡처해 주세요
          </span>
          <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
        </label>

        {message && (
          <div
            className={`p-3 rounded-xl text-xs mb-3 flex items-start gap-2 ${
              holdings.length > 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"
            }`}
          >
            {holdings.length > 0 ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{message}</span>
          </div>
        )}

        {holdings.length > 0 && (
          <div className="space-y-3">
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              {holdings.map((h, idx) => (
                <div key={idx} className="p-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{h.name}</div>
                    <div className="text-slate-500">
                      {h.ticker} · {h.market}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-slate-800">{h.quantity}주</div>
                    <div className="text-slate-500">
                      평단 {Number(h.avg_price).toLocaleString()} {h.currency}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="rounded"
              />
              기존 계좌 보유 종목을 지우고 이 목록으로 덮어쓰기
            </label>

            <button
              onClick={handleApply}
              disabled={applying}
              className="w-full py-3 rounded-xl bg-[#2557D6] text-white font-bold text-sm"
            >
              {applying ? "반영 중..." : `${holdings.length}개 종목 계좌에 반영하기`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
