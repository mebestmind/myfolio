"use client";

import { RefreshCw } from "lucide-react";

interface HeaderProps {
  title: string;
  onRefresh?: () => void;
  refreshing?: boolean;
}

export default function Header({ title, onRefresh, refreshing }: HeaderProps) {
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
    </header>
  );
}
