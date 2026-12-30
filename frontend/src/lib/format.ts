/** 한국식 원화 표기 (예: 4억 2,571만 원, 52.3만 원, 85,000원) */
export function formatKRW(amount: number, short = false): string {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(Math.round(amount));

  if (abs >= 100_000_000) {
    const eok = Math.floor(abs / 100_000_000);
    const man = Math.round((abs % 100_000_000) / 10_000);
    if (man === 0) return `${sign}${eok}억${short ? "" : " 원"}`;
    return `${sign}${eok}억 ${man.toLocaleString()}만${short ? "" : " 원"}`;
  }
  if (abs >= 10_000) {
    const man = abs / 10_000;
    if (abs < 1_000_000 && !Number.isInteger(man)) {
      return `${sign}${man.toFixed(1)}만${short ? "" : " 원"}`;
    }
    return `${sign}${Math.round(man).toLocaleString()}만${short ? "" : " 원"}`;
  }
  return `${sign}${abs.toLocaleString()}원`;
}

export function formatPrice(price: number, currency: string): string {
  if (currency === "USD") {
    return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${Math.round(price).toLocaleString()}원`;
}

export function formatPct(pct: number): string {
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(2)}%`;
}

/** 한국식 등락 색상: 상승 빨강, 하락 파랑 */
export function trendColor(val: number): string {
  if (val > 0) return "text-[#DC2626]";
  if (val < 0) return "text-[#2563EB]";
  return "text-slate-500";
}

export function trendBg(val: number): string {
  if (val > 0) return "bg-red-50 text-[#DC2626]";
  if (val < 0) return "bg-blue-50 text-[#2563EB]";
  return "bg-slate-100 text-slate-600";
}
