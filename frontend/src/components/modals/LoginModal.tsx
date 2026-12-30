"use client";

import { useEffect, useState } from "react";
import { X, LogOut, ShieldCheck, ExternalLink, AlertCircle } from "lucide-react";
import {
  AuthState,
  detectInAppBrowser,
  getLoginUrl,
  logoutUser,
} from "@/lib/auth";

interface LoginModalProps {
  open: boolean;
  auth: AuthState;
  authError?: { code: string; provider?: string; email?: string } | null;
  onClose: () => void;
  onAuthChanged: () => void;
}

const PROVIDER_LABELS: Record<string, string> = {
  kakao: "카카오",
  google: "Google",
};

export default function LoginModal({
  open,
  auth,
  authError,
  onClose,
  onAuthChanged,
}: LoginModalProps) {
  const [inAppInfo, setInAppInfo] = useState({ isInApp: false, isKakao: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setInAppInfo(detectInAppBrowser());
  }, []);

  if (!open) return null;

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logoutUser();
      onAuthChanged();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = (provider: "kakao" | "google") => {
    if (provider === "google" && inAppInfo.isInApp) return;
    window.location.href = getLoginUrl(provider);
  };

  const externalOpenHref =
    typeof window !== "undefined" && inAppInfo.isKakao
      ? `kakaotalk://web/openExternal?url=${encodeURIComponent(window.location.href)}`
      : "#";

  const providersConfigured = auth.providers.kakao || auth.providers.google;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
      <div className="w-full max-w-[480px] bg-white rounded-t-3xl p-5 max-h-[88vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#2557D6]" />
            <h2 className="text-base font-bold text-slate-900">
              {auth.authenticated ? "내 계정" : "소셜 로그인 · 회원가입"}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 허용 명단 거부 또는 OAuth 오류 배너 */}
        {authError && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-3 text-xs text-red-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div>
              {authError.code === "not_allowed" ? (
                <>
                  <b>
                    {PROVIDER_LABELS[authError.provider || ""] || authError.provider || "선택한"} (
                    {authError.email || "이메일"})
                  </b>{" "}
                  계정은 허용 명단에 등록되어 있지 않습니다.
                </>
              ) : (
                <>로그인 처리 중 오류가 발생했습니다 ({authError.code}). 다시 시도해 주세요.</>
              )}
            </div>
          </div>
        )}

        {auth.authenticated && auth.user ? (
          <div className="space-y-3">
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-4 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">로그인 공급자</span>
                <span className="font-bold text-slate-800">
                  {PROVIDER_LABELS[auth.user.provider] || auth.user.provider}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">이름</span>
                <span className="font-bold text-slate-800">{auth.user.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">이메일</span>
                <span className="font-mono text-slate-700">{auth.user.email}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">권한</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-[#16377E] font-bold">
                  {auth.user.role === "owner" ? "관리자" : "회원"}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              로그인된 이메일 계정으로 클라우드 DB(`user:{auth.user.email}`)가 자동 동기화됩니다.
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={handleLogout}
              className="w-full py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              <span>로그아웃</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 leading-relaxed">
              카카오 또는 Google 계정으로 로그인하면 내 계좌·종목·전략이 개인 클라우드 DB에 자동 저장됩니다.
              {auth.allowlist_enabled && " (허용 명단에 등록된 이메일만 이용할 수 있습니다.)"}
            </p>

            {!providersConfigured && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900 space-y-1">
                <div className="font-bold">OAuth 키 미설정 (1인 개인 모드 동작 중)</div>
                <div className="text-[11px] leading-relaxed">
                  Cloudflare Pages 환경변수(또는 로컬 <code>.env</code>)에{" "}
                  <code>AUTH_SESSION_SECRET</code>과 <code>KAKAO_CLIENT_ID</code> /{" "}
                  <code>GOOGLE_CLIENT_ID</code>를 등록하면 아래 버튼이 즉시 활성화됩니다.
                </div>
              </div>
            )}

            {/* 카카오 로그인 (메인) */}
            <button
              type="button"
              disabled={!auth.providers.kakao}
              onClick={() => handleLogin("kakao")}
              className={`w-full py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition ${
                auth.providers.kakao
                  ? "bg-[#FEE500] text-[#191919] hover:brightness-95 shadow-sm"
                  : "bg-[#FEE500]/50 text-[#191919]/50 cursor-not-allowed"
              }`}
            >
              <span>카카오 계정으로 시작하기</span>
            </button>

            {/* Google 로그인 */}
            <button
              type="button"
              disabled={!auth.providers.google || inAppInfo.isInApp}
              onClick={() => handleLogin("google")}
              className={`w-full py-3.5 rounded-xl font-bold text-sm border flex items-center justify-center gap-2 transition ${
                auth.providers.google && !inAppInfo.isInApp
                  ? "bg-white border-slate-200 text-slate-800 hover:bg-slate-50 shadow-sm"
                  : "bg-slate-50 border-dashed border-slate-200 text-slate-400 cursor-not-allowed"
              }`}
            >
              <span>Google 계정으로 시작하기</span>
            </button>

            {/* 한국 인앱 브라우저 Google OAuth 차단 대응 배너 */}
            {inAppInfo.isInApp && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between gap-2 text-xs text-amber-900">
                <span>
                  <b>Google 로그인</b>은 {inAppInfo.isKakao ? "카톡 밖" : "Chrome·Safari"} 브라우저에서
                  열어야 해요.
                </span>
                {inAppInfo.isKakao && (
                  <a
                    href={externalOpenHref}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-900 text-white text-[11px] font-bold"
                  >
                    <span>외부 열기</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            <div className="text-[11px] text-slate-400 text-center pt-1">
              OAuth 콜백 주소: <code>/api/auth/callback/kakao</code> ·{" "}
              <code>/api/auth/callback/google</code>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
