"use client";

import { useEffect, useState } from "react";
import { X, Cloud, RefreshCw, Copy, Check, AlertTriangle, RotateCcw, KeyRound } from "lucide-react";
import {
  getSyncKey,
  setSyncKey,
  subscribeSyncState,
  pullFromServer,
  pushToServer,
  resetServerStore,
  SyncState,
} from "@/lib/sync";
import { loadDb, saveDbLocalOnly, resetLocalDb } from "@/lib/store";

interface SyncModalProps {
  open: boolean;
  onClose: () => void;
  onSynced: () => void;
}

export default function SyncModal({ open, onClose, onSynced }: SyncModalProps) {
  const [syncState, setSyncState] = useState<SyncState>({
    status: "idle",
    version: 0,
    updatedAt: null,
    userId: null,
    backupCount: 0,
    message: "",
  });
  const [keyInput, setKeyInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [armedReset, setArmedReset] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsub = subscribeSyncState(setSyncState);
    setKeyInput(getSyncKey());
    return unsub;
  }, [open]);

  if (!open) return null;

  const handleSaveKeyAndPull = async () => {
    setBusy(true);
    try {
      setSyncKey(keyInput);
      const res = await pullFromServer({
        getLocalDb: loadDb,
        applyLocalDb: saveDbLocalOnly,
      });
      if (res.updated) onSynced();
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateKey = () => {
    const rand =
      "mf-" +
      Array.from(crypto.getRandomValues(new Uint8Array(6)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    setKeyInput(rand);
  };

  const handleCopyKey = async () => {
    if (!keyInput.trim()) return;
    try {
      await navigator.clipboard.writeText(keyInput.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // 클립보드 권한 없음
    }
  };

  const handleForcePush = async () => {
    setBusy(true);
    try {
      await pushToServer(loadDb(), { force: true });
    } finally {
      setBusy(false);
    }
  };

  const handlePullLatest = async () => {
    setBusy(true);
    try {
      const res = await pullFromServer({
        getLocalDb: loadDb,
        applyLocalDb: saveDbLocalOnly,
      });
      if (res.updated) onSynced();
    } finally {
      setBusy(false);
    }
  };

  const handleTwoStepReset = async () => {
    if (!armedReset) {
      setArmedReset(true);
      setTimeout(() => setArmedReset(false), 5000);
      return;
    }
    setBusy(true);
    setArmedReset(false);
    try {
      await resetServerStore();
      resetLocalDb();
      onSynced();
    } finally {
      setBusy(false);
    }
  };

  const badgeLabel =
    syncState.status === "synced"
      ? "동기화됨"
      : syncState.status === "syncing"
      ? "동기화 중..."
      : syncState.status === "conflict"
      ? "버전 충돌"
      : syncState.status === "unconfigured"
      ? "키 설정 필요"
      : "로컬 모드";

  const badgeStyle =
    syncState.status === "synced"
      ? "bg-emerald-100 text-emerald-700"
      : syncState.status === "conflict"
      ? "bg-red-100 text-red-700"
      : syncState.status === "syncing"
      ? "bg-blue-100 text-blue-700"
      : "bg-slate-100 text-slate-600";

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
      <div className="w-full max-w-[480px] bg-white rounded-t-3xl p-5 max-h-[88vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-[#2557D6]" />
            <h2 className="text-base font-bold text-slate-900">클라우드 DB 동기화</h2>
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${badgeStyle}`}>
              {badgeLabel}
            </span>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          PC와 스마트폰에 같은 <b>동기화 키</b>를 입력하면 계좌·종목·전략·노트가 서버 DB에 자동 저장됩니다.
          추후 회원가입(OAuth)을 켜면 로그인 이메일 계정으로 DB 구조 그대로 자동 전환됩니다.
        </p>

        {/* 현재 상태 박스 */}
        <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-3 text-xs space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-500">버전 / 자동 백업</span>
            <span className="font-bold text-slate-800">
              v{syncState.version} · 백업 {syncState.backupCount}건
            </span>
          </div>
          {syncState.userId && (
            <div className="flex justify-between">
              <span className="text-slate-500">저장 공간 ID</span>
              <span className="font-mono text-[11px] text-slate-600">{syncState.userId}</span>
            </div>
          )}
          {syncState.updatedAt && (
            <div className="flex justify-between">
              <span className="text-slate-500">마지막 동기화</span>
              <span className="text-slate-700">
                {new Date(syncState.updatedAt).toLocaleString("ko-KR")}
              </span>
            </div>
          )}
          {syncState.message && (
            <div className="pt-1 text-[11px] text-[#2557D6] font-medium">{syncState.message}</div>
          )}
        </div>

        {/* 버전 충돌 시 해결 옵션 */}
        {syncState.status === "conflict" && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-3 space-y-2 text-xs text-red-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>
                다른 기기에서 먼저 저장된 최신 버전(v{syncState.conflictServerVersion})이 있습니다.
                어느 데이터를 유지할까요?
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handlePullLatest}
                className="py-2 rounded-xl bg-white border border-red-200 font-bold text-red-700"
              >
                서버 최신본 불러오기
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleForcePush}
                className="py-2 rounded-xl bg-red-600 font-bold text-white"
              >
                내 화면으로 덮어쓰기
              </button>
            </div>
          </div>
        )}

        {/* 동기화 키 설정 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5" /> 내 동기화 키 (4자 이상)
            </label>
            <button
              type="button"
              onClick={handleGenerateKey}
              className="text-[11px] font-semibold text-[#2557D6]"
            >
              랜덤 키 생성
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="예: mf-mysecret2026 (비워두면 로컬 기본)"
              className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono"
            />
            <button
              type="button"
              onClick={handleCopyKey}
              className="px-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-600"
              title="동기화 키 복사"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveKeyAndPull}
              className="py-2.5 rounded-xl bg-[#2557D6] text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
              <span>키 저장 · 지금 동기화</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleForcePush}
              className="py-2.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
            >
              내 데이터를 서버에 저장
            </button>
          </div>
        </div>

        {/* 2단계 클릭 안전 초기화 (삭제 전 자동 백업) */}
        <div className="pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={busy}
            onClick={handleTwoStepReset}
            className={`w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              armedReset
                ? "bg-red-600 text-white"
                : "bg-slate-50 text-slate-500 border border-slate-200 hover:bg-red-50 hover:text-red-600"
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {armedReset
                ? "한 번 더 누르면 서버 백업 후 초기화됩니다"
                : "내 데이터 초기화 (서버 자동 백업 후 리셋)"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
