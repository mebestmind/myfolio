"use client";

import { Home, Target, BookOpen, BarChart3, Wallet } from "lucide-react";

export type TabKey = "home" | "strategy" | "notes" | "market" | "assets";

interface BottomNavProps {
  active: TabKey;
  onChange: (tab: TabKey) => void;
}

const TABS: { key: TabKey; label: string; icon: any }[] = [
  { key: "home", label: "홈", icon: Home },
  { key: "strategy", label: "내 전략", icon: Target },
  { key: "notes", label: "투자노트", icon: BookOpen },
  { key: "market", label: "시장", icon: BarChart3 },
  { key: "assets", label: "내 자산", icon: Wallet },
];

export default function BottomNav({ active, onChange }: BottomNavProps) {
  return (
    <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[480px] z-40 bg-white border-t border-slate-200 px-2 py-1.5 flex items-center justify-around shadow-[0_-4px_12px_rgba(15,38,92,0.06)]">
      {TABS.map((t) => {
        const Icon = t.icon;
        const isActive = active === t.key;
        return (
          <button
            key={t.key}
            onClick={() => onChange(t.key)}
            className={`flex flex-col items-center justify-center w-16 py-1.5 rounded-xl transition ${
              isActive
                ? "bg-[#16377E] text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Icon className="w-4 h-4 mb-0.5" strokeWidth={isActive ? 2.4 : 1.9} />
            <span className="text-[11px] font-semibold leading-tight">{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
