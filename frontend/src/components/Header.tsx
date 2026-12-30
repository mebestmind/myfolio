"use client";

import { RefreshCw, Cloud, CloudOff, AlertTriangle, User } from "lucide-react";
import type { SyncStatus } from "@/lib/sync";
import type { AuthUser } from "@/lib/auth";

interface HeaderProps {
  title: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  syncStatus?: SyncStatus;
  onOpenSync?: () => void;
  authUser?: AuthUser | null;
  onOpenAuth?: () => void;
}

export default function Header({
  title,
  onRefresh,
  refreshing,
  syncStatus = "idle",
  onOpenSync,
  authUser,
  onOpenAuth,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#102C6B] text-white px-4 py-3 flex items-center justify-between shadow-sm">
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-[#0D9488] flex items-center justify-center font-extrabold text-xs tracking-tighter shadow">
          MF
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-[15px] tracking-tight">
            마이<span className="text-[#2DD4BF]">폴리오</span>
          </span>
          <span className="text-white/30">|</span>
          <span className="text-[14px] font-medium text-white/95">{title}</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        {onOpenAuth && (
          <button
            onClick={onOpenAuth}
            title={authUser ? `${authUser.name} (${authUser.email})` : "소셜 로그인"}
            className="flex items-center gap-1 text-xs bg-white/10 hover:bg-white/20 px-2 py-1.5 rounded-full transition"
          >
            <User className={`w-3.5 h-3.5 ${authUser ? "text-[#2DD4BF]" : "text-white/80"}`} />
            {authUser && <span className="max-w-[44px] truncate">{authUser.name}</span>}
          </button>
        )}

        {onOpenSync && (
          <button
            onClick={onOpenSync}
            title="클라우드 DB 동기화"
            className="relative flex items-center gap-1 text-xs bg-white/10 hover:bg-white/20 px-2.5 py-1.5 rounded-full transition"
          >
            {syncStatus === "conflict" ? (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
            ) : syncStatus === "offline" || syncStatus === "unconfigured" ? (
              <CloudOff className="w-3.5 h-3.5 text-slate-300" />
            ) : (
              <Cloud
                className={`w-3.5 h-3.5 ${
                  syncStatus === "synced"
                    ? "text-emerald-300"
                    : syncStatus === "syncing"
                    ? "text-blue-200 animate-pulse"
                    : "text-white/80"
                }`}
              />
            )}
            <span>동기화</span>
          </button>
        )}

        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={refreshing}
            title="실시간 시세 새로고침"
            className="flex items-center gap-1 text-xs bg-white/10 hover:bg-white/20 px-2.5 py-1.5 rounded-full transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>시세갱신</span>
          </button>
        )}
      </div>
    </header>
  );
}
