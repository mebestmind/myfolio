/**
 * 연금 계좌 규칙 점검 순수 엔진 (저장·네트워크 호출 없음)
 * - red: 규정 위반 (IRP/DC 내 매수 불가 상품, 위험자산 70% 초과)
 * - yellow: 확인 필요 (위험자산 65~70% 근접, 현금성 자산 과다, 미분류 상품)
 * - info: 안내 (연령·세액공제 한도·정상 점검)
 */

export type Severity = "red" | "yellow" | "info";
export type AssetRiskClass = "risk" | "safe" | "prohibited" | "unknown";

export interface PensionFinding {
  severity: Severity;
  code: string;
  accountId?: number;
  accountName?: string;
  title: string;
  detail: string;
}

export interface PensionAccountReport {
  accountId: number;
  accountName: string;
  category: string;
  totalValueKrw: number;
  riskValueKrw: number;
  safeValueKrw: number;
  cashValueKrw: number;
  riskRatioPct: number;
  cashRatioPct: number;
  subjectTo70Rule: boolean;
  findings: PensionFinding[];
}

export interface PensionCheckResult {
  hasPensionAccounts: boolean;
  accounts: PensionAccountReport[];
  findings: PensionFinding[];
  count: {
    red: number;
    yellow: number;
    info: number;
  };
}

const PROHIBITED_PATTERNS = [
  /레버리지/i,
  /인버스/i,
  /\b2x\b/i,
  /\b3x\b/i,
  /\bTQQQ\b/i,
  /\bSQQQ\b/i,
  /\bSOXL\b/i,
  /\bSOXS\b/i,
  /선물인버스/i,
];

const SAFE_PATTERNS = [
  /채권/i,
  /국채/i,
  /국고채/i,
  /단기채/i,
  /초단기/i,
  /회사채/i,
  /머니마켓/i,
  /\bMMF\b/i,
  /\bKOFR\b/i,
  /\bCD금리\b/i,
  /\bTDF\b/i,
  /채권혼합/i,
  /자산배분/i,
  /\bTLT\b|\bSHY\b|\bIEF\b|\bAGG\b|\bBND\b|\bSGOV\b|\bBIL\b/i,
];

const RISK_PATTERNS = [
  /S&P\s*500/i,
  /나스닥|NASDAQ/i,
  /반도체|AI|테크|배당|성장|코스피|코스닥|200|미국|인도|중국|일본|리츠|REIT|커버드콜|금현물|골드/i,
  /\bSPY\b|\bQQQ\b|\bSCHD\b|\bVOO\b|\bVTI\b|\bJEPI\b|\bJEPQ\b/i,
];

export function classifyPensionHolding(
  holding: {
    ticker?: string;
    name?: string;
    asset_type?: string;
    sector?: string;
  },
  isRetirementAccount: boolean
): AssetRiskClass {
  const text = `${holding.ticker || ""} ${holding.name || ""} ${holding.sector || ""}`;

  // 레버리지/인버스/파생형은 연금계좌(특히 IRP/DC) 매수 불가
  if (PROHIBITED_PATTERNS.some((re) => re.test(text))) {
    return "prohibited";
  }

  // IRP/DC 퇴직연금은 개별 주식 직접 투자 불가
  if (isRetirementAccount && holding.asset_type === "STOCK") {
    return "prohibited";
  }

  if (SAFE_PATTERNS.some((re) => re.test(text))) {
    return "safe";
  }

  if (holding.asset_type === "STOCK" || RISK_PATTERNS.some((re) => re.test(text))) {
    return "risk";
  }

  return "unknown";
}

export function evaluatePensionRules(params: {
  accounts: any[];
  currentAge?: number;
  cashLimitRatio?: number; // 기본 0.30 (30%)
}): PensionCheckResult {
  const cashLimitRatio = params.cashLimitRatio ?? 0.3;
  const pensionAccounts = (params.accounts || []).filter((acc) => {
    const cat = String(acc.category || "");
    return acc.is_pension || cat === "연금저축" || cat === "IRP" || cat === "DC";
  });

  if (pensionAccounts.length === 0) {
    return {
      hasPensionAccounts: false,
      accounts: [],
      findings: [],
      count: { red: 0, yellow: 0, info: 0 },
    };
  }

  const accountReports: PensionAccountReport[] = [];
  const allFindings: PensionFinding[] = [];

  for (const acc of pensionAccounts) {
    const cat = String(acc.category || "");
    const subjectTo70Rule = cat === "IRP" || cat === "DC";
    const accFindings: PensionFinding[] = [];

    const cashVal = Number(acc.cash_total_krw || 0);
    let riskVal = 0;
    let safeVal = cashVal;
    let unknownCount = 0;
    const prohibitedNames: string[] = [];

    for (const h of acc.holdings || []) {
      const val = Number(h.value_krw || 0);
      const cls = classifyPensionHolding(h, subjectTo70Rule);
      if (cls === "prohibited") {
        riskVal += val;
        prohibitedNames.push(h.name || h.ticker || "미상 종목");
      } else if (cls === "safe") {
        safeVal += val;
      } else if (cls === "risk") {
        riskVal += val;
      } else {
        // 미분류 상품은 보수적으로 위험자산에 합산하고 확인 필요 표시
        riskVal += val;
        unknownCount += 1;
      }
    }

    const totalVal = Math.max(0, Number(acc.total_value_krw || riskVal + safeVal));
    const riskRatioPct = totalVal > 0 ? Math.round((riskVal / totalVal) * 1000) / 10 : 0;
    const cashRatioPct = totalVal > 0 ? Math.round((cashVal / totalVal) * 1000) / 10 : 0;

    // 1) 매수 불가 상품 점검 (red)
    if (prohibitedNames.length > 0) {
      accFindings.push({
        severity: "red",
        code: "PROHIBITED_PRODUCT",
        accountId: acc.id,
        accountName: acc.name,
        title: `${acc.name}: 편입 제한 상품 감지 (${prohibitedNames.length}건)`,
        detail: `${prohibitedNames.slice(0, 3).join(", ")} — ${
          subjectTo70Rule
            ? "IRP/DC 계좌에서는 개별주식·레버리지·인버스 상품 편입이 제한됩니다."
            : "연금저축 계좌에서는 레버리지·인버스 ETF 편입이 제한됩니다."
        }`,
      });
    }

    // 2) IRP/DC 위험자산 70% 한도 점검 (red / yellow)
    if (subjectTo70Rule && totalVal > 0) {
      if (riskRatioPct > 70) {
        const excessKrw = Math.round(riskVal - totalVal * 0.7);
        accFindings.push({
          severity: "red",
          code: "RISK_OVER_70",
          accountId: acc.id,
          accountName: acc.name,
          title: `${acc.name}: 위험자산 비중 ${riskRatioPct}% (70% 초과)`,
          detail: `안전·채권형 자산이 최소 30% 필요하며, 현재 약 ${Math.round(
            excessKrw / 10000
          ).toLocaleString()}만 원 초과 상태입니다.`,
        });
      } else if (riskRatioPct >= 65) {
        accFindings.push({
          severity: "yellow",
          code: "RISK_NEAR_70",
          accountId: acc.id,
          accountName: acc.name,
          title: `${acc.name}: 위험자산 비중 ${riskRatioPct}% (한도 근접)`,
          detail: "추가 매수나 주가 상승 시 70% 한도에 도달해 신규 위험자산 매수가 제한될 수 있습니다.",
        });
      }
    }

    // 3) 현금성 자산 과다 점검 (yellow)
    if (totalVal > 0 && cashRatioPct > cashLimitRatio * 100) {
      accFindings.push({
        severity: "yellow",
        code: "HIGH_CASH",
        accountId: acc.id,
        accountName: acc.name,
        title: `${acc.name}: 대기 현금 비중 ${cashRatioPct}%`,
        detail: `기준(${Math.round(cashLimitRatio * 100)}%)보다 현금 비중이 높습니다. 단기채·MMF·적립식 분할 매수를 검토해 보세요.`,
      });
    }

    // 4) 미분류 상품 확인 필요 (yellow)
    if (unknownCount > 0) {
      accFindings.push({
        severity: "yellow",
        code: "UNKNOWN_CLASS",
        accountId: acc.id,
        accountName: acc.name,
        title: `${acc.name}: 위험/안전 미분류 상품 ${unknownCount}건`,
        detail: "보수적으로 위험자산에 포함해 계산했습니다. 실제 안전자산(채권혼합·TDF 등) 여부를 확인해 주세요.",
      });
    }

    accountReports.push({
      accountId: acc.id,
      accountName: acc.name,
      category: cat,
      totalValueKrw: totalVal,
      riskValueKrw: Math.round(riskVal),
      safeValueKrw: Math.round(safeVal),
      cashValueKrw: Math.round(cashVal),
      riskRatioPct,
      cashRatioPct,
      subjectTo70Rule,
      findings: accFindings,
    });
    allFindings.push(...accFindings);
  }

  // 고객 단위 안내 (info)
  if (typeof params.currentAge === "number" && params.currentAge > 0) {
    const yearsTo55 = 55 - params.currentAge;
    if (yearsTo55 > 0) {
      allFindings.push({
        severity: "info",
        code: "AGE_UNTIL_55",
        title: `연금 개시(만 55세)까지 약 ${yearsTo55}년 남음`,
        detail: "연금저축(최대 600만 원) + IRP 합산 연 900만 원 세액공제 한도를 활용할 수 있습니다.",
      });
    } else {
      allFindings.push({
        severity: "info",
        code: "AGE_OVER_55",
        title: "만 55세 이상 연금 수령 가능 구간",
        detail: "연간 사적연금 수령액 1,500만 원 이하 유지 시 저율 연금소득세(3.3~5.5%) 적용 대상입니다.",
      });
    }
  }

  const count = {
    red: allFindings.filter((f) => f.severity === "red").length,
    yellow: allFindings.filter((f) => f.severity === "yellow").length,
    info: allFindings.filter((f) => f.severity === "info").length,
  };

  return {
    hasPensionAccounts: true,
    accounts: accountReports,
    findings: allFindings,
    count,
  };
}
