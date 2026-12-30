"use client";

import { useState } from "react";
import { X, Upload, CheckCircle2, AlertCircle, FileText } from "lucide-react";
import { api } from "@/lib/api";
import { parsePensionPdf } from "@/lib/pension-pdf";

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
  const [progressText, setProgressText] = useState("");
  const [message, setMessage] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [holdings, setHoldings] = useState<any[]>([]);
  const [applying, setApplying] = useState(false);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setProgressText("");
    setMessage("");
    setWarnings([]);
    setHoldings([]);

    try {
      const isPdf =
        file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

      if (isPdf) {
        const res = await parsePensionPdf(file, {
          onProgress: (txt) => setProgressText(txt),
          onAiFallback: async (imgFile) => api.parseOcr(imgFile),
        });
        setHoldings(res.holdings || []);
        setWarnings(res.warnings || []);
        const { totalPages, localParsedPages, aiFallbackPages } = res.stats;
        setMessage(
          res.holdings.length > 0
            ? `PDF ${totalPages}페이지 분석 완료 (로컬 파싱 ${localParsedPages}p · AI OCR 폴백 ${aiFallbackPages}p)`
            : `PDF ${totalPages}페이지에서 보유 종목을 찾지 못했습니다. (로컬 ${localParsedPages}p · AI 폴백 ${aiFallbackPages}p)`
        );
      } else {
        setProgressText("AI가 잔고 화면을 분석 중...");
        const res = await api.parseOcr(file);
        setHoldings(res.holdings || []);
        setMessage(res.message || "");
      }
    } catch (err: any) {
      setMessage(err.message || "파일 분석에 실패했습니다.");
    } finally {
      setLoading(false);
      setProgressText("");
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
      setWarnings([]);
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
          <h2 className="text-base font-bold text-slate-900">잔고 캡처 · 연금 PDF 업데이트</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500 mb-3">
          증권사 잔고 스크린샷(PNG/JPG) 또는 통합연금포털·증권사 잔고 PDF를 올리면 자동으로 읽어옵니다.
          PDF는 브라우저에서 먼저 로컬 파싱하고, 스캔본 페이지만 AI OCR로 전환합니다.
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
          <div className="flex items-center gap-2 text-[#2557D6] mb-2">
            <Upload className="w-6 h-6" />
            <FileText className="w-6 h-6" />
          </div>
          <span className="text-sm font-semibold text-[#16377E] text-center">
            {loading ? progressText || "파일 분석 중..." : "잔고 캡처 또는 연금 PDF 선택"}
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            PNG · JPG · PDF (최대 10MB)
          </span>
          <input
            type="file"
            accept="image/*,application/pdf,.pdf"
            onChange={handleFileChange}
            className="hidden"
          />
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

        {warnings.length > 0 && (
          <div className="p-3 rounded-xl text-[11px] mb-3 bg-slate-50 border border-slate-200 text-slate-600 space-y-1">
            {warnings.map((w, i) => (
              <div key={i}>• {w}</div>
            ))}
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
