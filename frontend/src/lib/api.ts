import {
  loadDb,
  saveDb,
  fetchQuotesBatch,
  POPULAR_SYMBOLS,
  exportDbJson,
  importDbJson,
} from "./store";

const INDEX_SPECS = [
  { ticker: "^GSPC", name: "S&P 500" },
  { ticker: "^IXIC", name: "나스닥" },
  { ticker: "^DJI", name: "다우존스" },
  { ticker: "^SOX", name: "필라델피아 반도체" },
  { ticker: "^KS11", name: "코스피" },
  { ticker: "^KQ11", name: "코스닥" },
  { ticker: "KRW=X", name: "원/달러" },
  { ticker: "^VIX", name: "VIX 공포지수" },
];

export const api = {
  exportBackupJson: exportDbJson,
  importBackupJson: importDbJson,

  async getAssetsSummary(accountId?: number | null, refresh = false) {
    const db = loadDb();
    const tickers = [...new Set(["KRW=X", ...db.holdings.map((h: any) => h.ticker)])];
    const quotes = await fetchQuotesBatch(tickers, refresh);
    const usdKrw = quotes["KRW=X"]?.price || 1336.5;

    const accHoldingsMap: Record<number, any[]> = {};
    for (const h of db.holdings) {
      const q = quotes[h.ticker] || {};
      const currPrice = q.price > 0 ? q.price : h.avg_price;
      const fx = h.currency === "USD" ? usdKrw : 1;
      const costKrw = h.quantity * h.avg_price * fx;
      const valueKrw = h.quantity * currPrice * fx;
      const profitKrw = valueKrw - costKrw;
      const returnPct = costKrw > 0 ? (profitKrw / costKrw) * 100 : 0;
      const annualDivKrw = valueKrw * ((h.dividend_yield || 0) / 100);

      const enriched = {
        ...h,
        current_price: Math.round(currPrice * 100) / 100,
        day_change_pct: q.change_pct || 0,
        cost_krw: Math.round(costKrw),
        value_krw: Math.round(valueKrw),
        profit_krw: Math.round(profitKrw),
        return_pct: Math.round(returnPct * 100) / 100,
        annual_dividend_krw: Math.round(annualDivKrw),
      };
      if (!accHoldingsMap[h.account_id]) accHoldingsMap[h.account_id] = [];
      accHoldingsMap[h.account_id].push(enriched);
    }

    let securitiesTotal = 0;
    let pensionTotal = 0;
    const enrichedAccounts = db.accounts.map((acc: any) => {
      const items = accHoldingsMap[acc.id] || [];
      const stockVal = items.reduce((s, x) => s + x.value_krw, 0);
      const stockCost = items.reduce((s, x) => s + x.cost_krw, 0);
      const cashVal = (acc.cash_krw || 0) + (acc.cash_usd || 0) * usdKrw;
      const totalVal = stockVal + cashVal;
      const profitVal = stockVal - stockCost;
      const retPct = stockCost > 0 ? (profitVal / stockCost) * 100 : 0;
      const isPension = acc.category === "연금저축" || acc.category === "IRP";
      if (isPension) pensionTotal += totalVal;
      else securitiesTotal += totalVal;

      return {
        ...acc,
        is_pension: isPension,
        cash_total_krw: Math.round(cashVal),
        stock_value_krw: Math.round(stockVal),
        total_value_krw: Math.round(totalVal),
        cost_krw: Math.round(stockCost),
        profit_krw: Math.round(profitVal),
        return_pct: Math.round(retPct * 100) / 100,
        holdings_count: items.length,
        holdings: items,
      };
    });

    const others = db.other_assets || [];
    const realEstateTotal = others
      .filter((o: any) => o.category === "REAL_ESTATE")
      .reduce((s: number, o: any) => s + o.amount_krw, 0);
    const otherCashTotal = others
      .filter((o: any) => o.category === "CASH")
      .reduce((s: number, o: any) => s + o.amount_krw, 0);
    const goldTotal = others
      .filter((o: any) => o.category === "GOLD")
      .reduce((s: number, o: any) => s + o.amount_krw, 0);
    const loanTotal = others
      .filter((o: any) => o.category === "LOAN")
      .reduce((s: number, o: any) => s + o.amount_krw, 0);

    const grossAssets = securitiesTotal + pensionTotal + realEstateTotal + otherCashTotal + goldTotal;
    const netWorth = grossAssets - loanTotal;

    const assetAllocation = [
      { name: "증권", value: Math.round(securitiesTotal), color: "#2557D6" },
      { name: "연금", value: Math.round(pensionTotal), color: "#0D9488" },
      { name: "부동산", value: Math.round(realEstateTotal), color: "#6366F1" },
      { name: "예금·현금", value: Math.round(otherCashTotal), color: "#F59E0B" },
      { name: "금", value: Math.round(goldTotal), color: "#EAB308" },
    ]
      .filter((a) => a.value > 0)
      .map((a) => ({
        ...a,
        pct: grossAssets > 0 ? Math.round((a.value / grossAssets) * 1000) / 10 : 0,
      }));

    const filteredAccounts =
      accountId !== undefined && accountId !== null
        ? enrichedAccounts.filter((a: any) => a.id === accountId)
        : enrichedAccounts;
    const filteredHoldings = filteredAccounts.flatMap((a: any) => a.holdings);
    const accNameMap: Record<number, string> = {};
    db.accounts.forEach((a: any) => (accNameMap[a.id] = a.name));

    const mergedMap: Record<string, any> = {};
    for (const h of filteredHoldings) {
      if (!mergedMap[h.ticker]) {
        mergedMap[h.ticker] = {
          ticker: h.ticker,
          name: h.name,
          market: h.market,
          asset_type: h.asset_type,
          sector: h.sector,
          currency: h.currency,
          current_price: h.current_price,
          day_change_pct: h.day_change_pct,
          total_quantity: 0,
          total_cost_krw: 0,
          total_value_krw: 0,
          annual_dividend_krw: 0,
          dividend_yield: h.dividend_yield || 0,
          dividend_months: h.dividend_months || "3,6,9,12",
          accounts: [],
        };
      }
      const m = mergedMap[h.ticker];
      m.total_quantity += h.quantity;
      m.total_cost_krw += h.cost_krw;
      m.total_value_krw += h.value_krw;
      m.annual_dividend_krw += h.annual_dividend_krw;
      m.accounts.push({
        account_id: h.account_id,
        account_name: accNameMap[h.account_id] || "",
        holding_id: h.id,
        quantity: h.quantity,
        avg_price: h.avg_price,
        value_krw: h.value_krw,
        return_pct: h.return_pct,
      });
    }

    const totalStockVal = Object.values(mergedMap).reduce((s, m: any) => s + m.total_value_krw, 0);
    const totalStockCost = Object.values(mergedMap).reduce((s, m: any) => s + m.total_cost_krw, 0);
    const totalProfitKrw = totalStockVal - totalStockCost;
    const totalReturnPct = totalStockCost > 0 ? (totalProfitKrw / totalStockCost) * 100 : 0;

    const mergedHoldings = Object.values(mergedMap)
      .map((m: any) => {
        const profit = m.total_value_krw - m.total_cost_krw;
        const ret = m.total_cost_krw > 0 ? (profit / m.total_cost_krw) * 100 : 0;
        const weight = totalStockVal > 0 ? (m.total_value_krw / totalStockVal) * 100 : 0;
        return {
          ...m,
          total_profit_krw: Math.round(profit),
          return_pct: Math.round(ret * 100) / 100,
          weight_pct: Math.round(weight * 10) / 10,
          account_count: m.accounts.length,
        };
      })
      .sort((a: any, b: any) => b.total_value_krw - a.total_value_krw);

    const groupDist = (fn: (m: any) => string) => {
      const map: Record<string, number> = {};
      for (const m of mergedHoldings) {
        const k = fn(m);
        map[k] = (map[k] || 0) + m.total_value_krw;
      }
      return Object.entries(map)
        .map(([name, val]) => ({
          name,
          value_krw: Math.round(val),
          pct: totalStockVal > 0 ? Math.round((val / totalStockVal) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.value_krw - a.value_krw);
    };

    const annualDivKrw = mergedHoldings.reduce((s: number, m: any) => s + m.annual_dividend_krw, 0);
    const monthlyDivKrw = annualDivKrw / 12;
    const monthlyDivSchedule = Array.from({ length: 12 }, (_, idx) => {
      const mo = idx + 1;
      let total = 0;
      const breakdown: { ticker: string; name: string; amount_krw: number }[] = [];
      for (const m of mergedHoldings) {
        if ((m.annual_dividend_krw || 0) <= 0) continue;
        const months = String(m.dividend_months || "3,6,9,12")
          .split(",")
          .map((x) => Number(x.trim()))
          .filter((x) => x >= 1 && x <= 12);
        const effMonths = months.length > 0 ? months : [3, 6, 9, 12];
        if (effMonths.includes(mo)) {
          const per = m.annual_dividend_krw / effMonths.length;
          total += per;
          breakdown.push({ ticker: m.ticker, name: m.name, amount_krw: Math.round(per) });
        }
      }
      breakdown.sort((a, b) => b.amount_krw - a.amount_krw);
      return { month: mo, label: `${mo}월`, total_krw: Math.round(total), breakdown };
    });
    const financialAssets = securitiesTotal + pensionTotal + otherCashTotal;
    const yieldOnFin = financialAssets > 0 ? (annualDivKrw / financialAssets) * 100 : 0;

    const st = db.settings || { user_name: "투자자", current_age: 45, target_age: 55, annual_saving_krw: 18000000, expected_return_pct: 6 };
    const years = Math.max(1, (st.target_age || 55) - (st.current_age || 45));
    const r = (st.expected_return_pct || 6) / 100;
    let projected = financialAssets;
    for (let i = 0; i < years; i++) projected = (projected + (st.annual_saving_krw || 0)) * (1 + r);

    const underwater = mergedHoldings
      .filter((m: any) => m.return_pct < 0)
      .sort((a: any, b: any) => a.return_pct - b.return_pct);

    return {
      user_name: st.user_name || "투자자",
      usd_krw: Math.round(usdKrw * 100) / 100,
      net_worth_krw: Math.round(netWorth),
      gross_assets_krw: Math.round(grossAssets),
      total_debt_krw: Math.round(loanTotal),
      securities_total_krw: Math.round(securitiesTotal),
      pension_total_krw: Math.round(pensionTotal),
      asset_allocation: assetAllocation,
      accounts: enrichedAccounts,
      other_assets: others,
      portfolio_analysis: {
        account_count: filteredAccounts.length,
        holding_count: mergedHoldings.length,
        total_value_krw: Math.round(totalStockVal),
        total_cost_krw: Math.round(totalStockCost),
        total_profit_krw: Math.round(totalProfitKrw),
        total_return_pct: Math.round(totalReturnPct * 100) / 100,
        holdings: mergedHoldings,
        by_sector: groupDist((m) => m.sector || "기타"),
        by_type: groupDist((m) => (m.asset_type === "ETF" ? "ETF" : "개별주")),
        by_market: groupDist((m) => (m.market === "US" ? "미국" : "국내")),
        underwater_holdings: underwater,
      },
      dividend_summary: {
        annual_krw: Math.round(annualDivKrw),
        monthly_krw: Math.round(monthlyDivKrw),
        after_tax_monthly_krw: Math.round(monthlyDivKrw * 0.846),
        yield_on_financial_pct: Math.round(yieldOnFin * 100) / 100,
        monthly: monthlyDivSchedule,
      },
      projection: {
        current_age: st.current_age,
        target_age: st.target_age,
        years,
        annual_saving_krw: Math.round(st.annual_saving_krw),
        expected_return_pct: st.expected_return_pct,
        projected_krw: Math.round(projected),
      },
    };
  },

  async createAccount(data: any) {
    const db = loadDb();
    const id = ++db.nextId;
    db.accounts.push({ id, cash_krw: 0, cash_usd: 0, memo: "", ...data });
    saveDb(db);
    return { id, status: "created" };
  },

  async deleteAccount(id: number) {
    const db = loadDb();
    db.accounts = db.accounts.filter((a: any) => a.id !== id);
    db.holdings = db.holdings.filter((h: any) => h.account_id !== id);
    saveDb(db);
    return { status: "deleted" };
  },

  async createHolding(data: any) {
    const db = loadDb();
    const id = ++db.nextId;
    db.holdings.push({ id, dividend_yield: 0, dividend_months: "3,6,9,12", memo: "", ...data });
    saveDb(db);
    return { id, status: "created" };
  },

  async updateHolding(id: number, data: any) {
    const db = loadDb();
    db.holdings = db.holdings.map((h: any) => (h.id === id ? { ...h, ...data } : h));
    saveDb(db);
    return { status: "updated" };
  },

  async deleteHolding(id: number) {
    const db = loadDb();
    db.holdings = db.holdings.filter((h: any) => h.id !== id);
    saveDb(db);
    return { status: "deleted" };
  },

  async createOtherAsset(data: any) {
    const db = loadDb();
    const id = ++db.nextId;
    db.other_assets.push({ id, ...data });
    saveDb(db);
    return { id, status: "created" };
  },

  async deleteOtherAsset(id: number) {
    const db = loadDb();
    db.other_assets = db.other_assets.filter((o: any) => o.id !== id);
    saveDb(db);
    return { status: "deleted" };
  },

  async calcWaterDown(req: any) {
    const curTotal = req.current_qty * req.current_avg_price;
    const curReturnPct =
      req.current_avg_price > 0
        ? ((req.current_price - req.current_avg_price) / req.current_avg_price) * 100
        : 0;
    const result: any = {
      current_return_pct: Math.round(curReturnPct * 100) / 100,
      break_even_gain_needed_pct:
        req.current_price > 0 && req.current_avg_price > req.current_price
          ? Math.round(((req.current_avg_price - req.current_price) / req.current_price) * 10000) / 100
          : 0,
    };

    const addQty =
      req.add_qty ?? (req.add_amount && req.current_price > 0 ? req.add_amount / req.current_price : 0);
    if (addQty > 0) {
      const addAmt = addQty * req.current_price;
      const newQty = req.current_qty + addQty;
      const newAvg = (curTotal + addAmt) / newQty;
      const newRet = newAvg > 0 ? ((req.current_price - newAvg) / newAvg) * 100 : 0;
      result.after_buy = {
        add_qty: Math.round(addQty * 10000) / 10000,
        add_amount: Math.round(addAmt * 100) / 100,
        new_qty: Math.round(newQty * 10000) / 10000,
        new_avg_price: Math.round(newAvg * 100) / 100,
        new_return_pct: Math.round(newRet * 100) / 100,
        new_break_even_gain_pct:
          req.current_price > 0 && newAvg > req.current_price
            ? Math.round(((newAvg - req.current_price) / req.current_price) * 10000) / 100
            : 0,
      };
    }

    if (
      req.target_avg_price &&
      req.current_price < req.target_avg_price &&
      req.target_avg_price < req.current_avg_price
    ) {
      const neededQty =
        (req.current_qty * (req.current_avg_price - req.target_avg_price)) /
        (req.target_avg_price - req.current_price);
      result.for_target_avg = {
        target_avg_price: req.target_avg_price,
        needed_qty: Math.round(neededQty * 100) / 100,
        needed_amount: Math.round(neededQty * req.current_price * 100) / 100,
      };
    }
    return result;
  },

  async getStrategyPortfolios() {
    const db = loadDb();
    const tickers = [...new Set(db.strategy_targets.map((t: any) => t.ticker))] as string[];
    const quotes = await fetchQuotesBatch(tickers);

    return db.strategy_portfolios.map((p: any) => {
      const items = db.strategy_targets
        .filter((t: any) => t.portfolio_id === p.id)
        .map((t: any) => {
          const q = quotes[t.ticker] || {};
          const curr = q.price > 0 ? q.price : t.entry_price;
          const entry = t.entry_price > 0 ? t.entry_price : curr;
          const retPct = entry > 0 ? ((curr - entry) / entry) * 100 : 0;
          return {
            ...t,
            current_price: Math.round(curr * 100) / 100,
            return_pct: Math.round(retPct * 100) / 100,
          };
        });
      const totalW = items.reduce((s: number, x: any) => s + Number(x.target_weight || 0), 0) || 100;
      const weightedRet = items.reduce(
        (s: number, x: any) => s + (x.target_weight / totalW) * x.return_pct,
        0
      );
      const avgDiv = items.reduce(
        (s: number, x: any) => s + (x.target_weight / totalW) * (x.dividend_yield || 0),
        0
      );
      const safeWeight = items
        .filter((x: any) => /안전|채권|MMF|머니마켓|예금|국고채/i.test(`${x.group_name || ""} ${x.name || ""}`))
        .reduce((s: number, x: any) => s + Number(x.target_weight || 0), 0);
      const riskWeight = Math.max(0, totalW - safeWeight);
      const monthlyDivWeight = items
        .filter((x: any) => String(x.dividend_months || "").split(",").filter(Boolean).length >= 12)
        .reduce((s: number, x: any) => s + Number(x.target_weight || 0), 0);

      return {
        ...p,
        weighted_return_pct: Math.round(weightedRet * 100) / 100,
        expected_dividend_yield_pct: Math.round(avgDiv * 100) / 100,
        risk_weight_pct: totalW > 0 ? Math.round((riskWeight / totalW) * 1000) / 10 : 0,
        safe_weight_pct: totalW > 0 ? Math.round((safeWeight / totalW) * 1000) / 10 : 0,
        monthly_div_ratio_pct: totalW > 0 ? Math.round((monthlyDivWeight / totalW) * 100) : 0,
        targets: items,
      };
    });
  },

  async getStrategyHistory() {
    const db = loadDb();
    return Array.isArray(db.strategy_history) ? db.strategy_history : [];
  },

  async createStrategyTarget(portfolioId: number, data: any) {
    const db = loadDb();
    const id = ++db.nextId;
    db.strategy_targets.push({ id, portfolio_id: portfolioId, ...data });
    const port = (db.strategy_portfolios || []).find((p: any) => p.id === portfolioId);
    const now = new Date();
    const dateStr = `${now.getMonth() + 1}/${now.getDate()}`;
    db.strategy_history = [
      {
        id: ++db.nextId,
        date: dateStr,
        kind: port?.kind || "GROWTH",
        portfolio_name: port?.name || "전략",
        action: "편입",
        summary: `${data.name} (${data.target_weight}%) 편입`,
      },
      ...(db.strategy_history || []),
    ].slice(0, 20);
    saveDb(db);
    return { id, status: "created" };
  },

  async updateStrategyTarget(targetId: number, data: any) {
    const db = loadDb();
    const prev = (db.strategy_targets || []).find((t: any) => t.id === targetId);
    db.strategy_targets = db.strategy_targets.map((t: any) =>
      t.id === targetId ? { ...t, ...data } : t
    );
    if (prev) {
      const port = (db.strategy_portfolios || []).find((p: any) => p.id === prev.portfolio_id);
      const now = new Date();
      const dateStr = `${now.getMonth() + 1}/${now.getDate()}`;
      db.strategy_history = [
        {
          id: ++db.nextId,
          date: dateStr,
          kind: port?.kind || "GROWTH",
          portfolio_name: port?.name || "전략",
          action: "비중조정",
          summary: `${data.name || prev.name} 목표 비중 ${data.target_weight ?? prev.target_weight}%`,
        },
        ...(db.strategy_history || []),
      ].slice(0, 20);
    }
    saveDb(db);
    return { status: "updated" };
  },

  async deleteStrategyTarget(targetId: number) {
    const db = loadDb();
    const prev = (db.strategy_targets || []).find((t: any) => t.id === targetId);
    db.strategy_targets = db.strategy_targets.filter((t: any) => t.id !== targetId);
    if (prev) {
      const port = (db.strategy_portfolios || []).find((p: any) => p.id === prev.portfolio_id);
      const now = new Date();
      const dateStr = `${now.getMonth() + 1}/${now.getDate()}`;
      db.strategy_history = [
        {
          id: ++db.nextId,
          date: dateStr,
          kind: port?.kind || "GROWTH",
          portfolio_name: port?.name || "전략",
          action: "제외",
          summary: `${prev.name} 제외`,
        },
        ...(db.strategy_history || []),
      ].slice(0, 20);
    }
    saveDb(db);
    return { status: "deleted" };
  },

  async getDividendCalc(investmentKrw: number) {
    const db = loadDb();
    const divPort = db.strategy_portfolios.find((p: any) => p.kind === "DIVIDEND");
    if (!divPort) {
      return { monthly: [], annual_krw: 0, monthly_avg_krw: 0, after_tax_monthly_krw: 0 };
    }
    const targets = db.strategy_targets.filter((t: any) => t.portfolio_id === divPort.id);
    const totalW = targets.reduce((s: number, t: any) => s + Number(t.target_weight || 0), 0) || 100;

    const monthly = Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      let total = 0;
      const breakdown: any[] = [];
      for (const t of targets) {
        const months = String(t.dividend_months || "1,2,3,4,5,6,7,8,9,10,11,12")
          .split(",")
          .map((x) => Number(x.trim()))
          .filter((x) => x >= 1 && x <= 12);
        if (months.includes(m)) {
          const alloc = investmentKrw * (t.target_weight / totalW);
          const annual = alloc * ((t.dividend_yield || 0) / 100);
          const per = annual / months.length;
          total += per;
          breakdown.push({ ticker: t.ticker, name: t.name, amount_krw: Math.round(per) });
        }
      }
      return { month: m, label: `${m}월`, total_krw: Math.round(total), breakdown };
    });

    const annualKrw = monthly.reduce((s, x) => s + x.total_krw, 0);
    const monthlyAvg = annualKrw / 12;
    return {
      investment_krw: Math.round(investmentKrw),
      annual_krw: Math.round(annualKrw),
      monthly_avg_krw: Math.round(monthlyAvg),
      after_tax_monthly_krw: Math.round(monthlyAvg * 0.846),
      monthly,
      targets,
    };
  },

  async getMarketIndices(refresh = false) {
    const quotes = await fetchQuotesBatch(
      INDEX_SPECS.map((x) => x.ticker),
      refresh
    );
    return {
      indices: INDEX_SPECS.map((spec) => {
        const q = quotes[spec.ticker] || { price: 0, change_pct: 0, live: false };
        return {
          ticker: spec.ticker,
          name: spec.name,
          price: q.price,
          change_pct: q.change_pct,
          live: q.live,
        };
      }),
    };
  },

  async searchSymbols(q: string) {
    const query = q.trim().toLowerCase();
    if (!query) return { results: POPULAR_SYMBOLS.slice(0, 12) };
    return {
      results: POPULAR_SYMBOLS.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          item.ticker.toLowerCase().includes(query) ||
          item.sector.toLowerCase().includes(query)
      ).slice(0, 15),
    };
  },

  async searchEtfs(q: string, brand = "") {
    if (typeof window === "undefined") return { total: 0, matched: 0, items: [] };
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (brand && brand !== "전체" && brand !== "미국 ETF") qs.set("brand", brand);
      const res = await fetch(`/api/etf?${qs.toString()}`);
      if (res.ok) return await res.json();
    } catch {
      // 폴백
    }
    return { total: 0, matched: 0, items: [] };
  },

  async getEtfDetail(code: string) {
    if (typeof window === "undefined") return null;
    try {
      const res = await fetch(`/api/etf?code=${encodeURIComponent(code)}`);
      if (res.ok) return await res.json();
    } catch {
      // 무시
    }
    return null;
  },

  async getQuote(ticker: string) {
    const t = ticker.trim().toUpperCase();
    const norm = /^\d{6}$/.test(t) ? `${t}.KS` : t;
    const quotes = await fetchQuotesBatch([norm], true);
    return quotes[norm];
  },

  async getStockChart(
    ticker: string,
    range: "1mo" | "3mo" | "6mo" | "1y" | "3y" = "1y",
    interval: "1d" | "1wk" | "1mo" = "1d"
  ) {
    const raw = ticker.trim().toUpperCase();
    const norm = /^\d{6}$/.test(raw) ? `${raw}.KS` : raw;

    // 1. 실시간 Cloudflare Pages Function API 우선 시도
    if (typeof window !== "undefined") {
      try {
        const res = await fetch(
          `/api/quote?chart=1&ticker=${encodeURIComponent(norm)}&range=${range}&interval=${interval}`
        );
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.points) && json.points.length >= 2) {
            return json;
          }
        }
      } catch {
        // 정적 캐시 폴백
      }

      // 2. 사전 빌드 정적 분할 종가 캐시(/data/close/<TICKER>.json) 폴백
      try {
        const safe = norm.replace(/[^A-Za-z0-9._=-]/g, "_");
        const r = await fetch(`/data/close/${encodeURIComponent(safe)}.json`);
        if (r.ok) {
          const q = await r.json();
          let pts: { d: string; c: number }[] = Array.isArray(q.history) ? q.history : [];
          if (pts.length >= 2) {
            const cutDays =
              range === "1mo" ? 22 : range === "3mo" ? 65 : range === "6mo" ? 130 : pts.length;
            pts = pts.slice(-cutDays);
            if (interval === "1wk") {
              pts = pts.filter((_, i) => i % 5 === 0 || i === pts.length - 1);
            } else if (interval === "1mo") {
              const byYm: Record<string, { d: string; c: number }> = {};
              pts.forEach((p) => {
                byYm[p.d.slice(0, 7)] = p;
              });
              pts = Object.values(byYm);
            }
            return {
              ticker: norm,
              price: q.price,
              change_pct: q.change_pct,
              currency: q.currency || (norm.endsWith(".KS") || norm.endsWith(".KQ") ? "KRW" : "USD"),
              high52w: q.high52w,
              low52w: q.low52w,
              live: false,
              points: pts,
            };
          }
        }
      } catch {
        // 무시
      }
    }
    return { ticker: norm, points: [], live: false };
  },

  async getMacroSummary() {
    const db = loadDb();
    const [{ indices }, staticBrief] = await Promise.all([
      this.getMarketIndices(false),
      (async () => {
        if (typeof window === "undefined") return null;
        try {
          const res = await fetch("/data/brief.json", { cache: "no-store" });
          if (res.ok) return await res.json();
        } catch {
          // 오프라인 시 DB/기본값 폴백
        }
        return null;
      })(),
    ]);
    const map: Record<string, any> = {};
    indices.forEach((i: any) => (map[i.ticker] = i));

    const savedMacro = staticBrief || db.macro || {
      updated_at: "실시간 시세 + 거시지표 요약",
      fomc: {
        target_range: "4.25 - 4.50%",
        effective_rate: "4.33%",
        us2y: "4.28%",
        us10y: "4.52%",
        next_meeting: "다음 FOMC 일정",
      },
      axes: [
        { name: "유동성", subtitle: "연준자산 · 금융여건", status: "우호", sigma: -0.05, favorable: 3, unfavorable: 2 },
        { name: "금리", subtitle: "미국채 10년 · 스프레드", status: "중립", sigma: -0.22, favorable: 2, unfavorable: 2 },
        { name: "이익", subtitle: "기업이익 · 성장 · 고용", status: "우호", sigma: 0.04, favorable: 3, unfavorable: 1 },
      ],
    };

    return {
      updated_at: savedMacro.updated_at,
      reestimated_at: savedMacro.reestimated_at || "",
      fomc: savedMacro.fomc,
      axes: savedMacro.axes,
      macro_map: savedMacro.macro_map || null,
      indicator_shocks: savedMacro.indicator_shocks || null,
      market_shocks: savedMacro.market_shocks || null,
      hot_indicators: savedMacro.hot_indicators || [],
      overnight_markets: savedMacro.overnight_markets || [],
      market_brief: savedMacro.market_brief || null,
      calendar: savedMacro.calendar || [],
      key_indicators: [
        { group: "위험선호", name: "VIX 공포지수", value: `${(map["^VIX"]?.price || 15.8).toFixed(2)}`, change: `${(map["^VIX"]?.change_pct || 0) >= 0 ? "+" : ""}${(map["^VIX"]?.change_pct || 0).toFixed(2)}%`, alert: false },
        { group: "반도체", name: "필라델피아 반도체(SOX)", value: `${Math.round(map["^SOX"]?.price || 5120).toLocaleString()}`, change: `${(map["^SOX"]?.change_pct || 0) >= 0 ? "+" : ""}${(map["^SOX"]?.change_pct || 0).toFixed(2)}%`, alert: false },
        { group: "환율", name: "원/달러 환율", value: `${(map["KRW=X"]?.price || 1336.5).toLocaleString()}원`, change: `${(map["KRW=X"]?.change_pct || 0) >= 0 ? "+" : ""}${(map["KRW=X"]?.change_pct || 0).toFixed(2)}%`, alert: true },
        { group: "미국지수", name: "S&P 500", value: `${(map["^GSPC"]?.price || 6050).toLocaleString()}`, change: `${(map["^GSPC"]?.change_pct || 0) >= 0 ? "+" : ""}${(map["^GSPC"]?.change_pct || 0).toFixed(2)}%`, alert: false },
        { group: "국내지수", name: "코스피 (KOSPI)", value: `${(map["^KS11"]?.price || 5210).toLocaleString()}`, change: `${(map["^KS11"]?.change_pct || 0) >= 0 ? "+" : ""}${(map["^KS11"]?.change_pct || 0).toFixed(2)}%`, alert: false },
        { group: "국내지수", name: "코스닥 (KOSDAQ)", value: `${(map["^KQ11"]?.price || 980).toLocaleString()}`, change: `${(map["^KQ11"]?.change_pct || 0) >= 0 ? "+" : ""}${(map["^KQ11"]?.change_pct || 0).toFixed(2)}%`, alert: false },
      ],
    };
  },

  async getNotes(category?: string) {
    const db = loadDb();
    const list = [...db.insight_notes].sort((a: any, b: any) => b.id - a.id);
    return {
      notes: category && category !== "전체" ? list.filter((n: any) => n.category === category) : list,
    };
  },

  async createNote(data: any) {
    const db = loadDb();
    const id = ++db.nextId;
    db.insight_notes.push({ id, source_url: "", tags: "", ...data });
    saveDb(db);
    return { id, status: "created" };
  },

  async updateNote(id: number, data: any) {
    const db = loadDb();
    db.insight_notes = db.insight_notes.map((n: any) =>
      n.id === id ? { ...n, ...data } : n
    );
    saveDb(db);
    return { status: "updated" };
  },

  async deleteNote(id: number) {
    const db = loadDb();
    db.insight_notes = db.insight_notes.filter((n: any) => n.id !== id);
    saveDb(db);
    return { status: "deleted" };
  },

  async parseOcr(file: File) {
    let uploadFile: File | Blob = file;
    // 모바일 고해상도 캡처(대용량 PNG/HEIC 등)를 브라우저에서 최대 1600px JPEG로 경량화
    if (typeof window !== "undefined" && file.type.startsWith("image/") && file.size > 800_000) {
      try {
        const bitmap = await createImageBitmap(file);
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
        const w = Math.max(1, Math.round(bitmap.width * scale));
        const h = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, w, h);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/jpeg", 0.85)
          );
          if (blob) {
            uploadFile = new File([blob], "capture.jpg", { type: "image/jpeg" });
          }
        }
        bitmap.close();
      } catch {
        // 리사이즈 실패 시 원본 그대로 전송
      }
    }

    const fd = new FormData();
    fd.append("file", uploadFile, uploadFile instanceof File ? uploadFile.name : "capture.jpg");
    const res = await fetch("/api/ocr", { method: "POST", body: fd });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        holdings: [],
        message:
          data?.message ||
          `OCR API 오류가 발생했습니다 (HTTP ${res.status}). 잠시 후 다시 시도해 주세요.`,
      };
    }
    return data || { holdings: [], message: "OCR 응답을 해석할 수 없습니다." };
  },

  async applyOcr(data: { account_id: number; replace_existing: boolean; holdings: any[] }) {
    const db = loadDb();
    if (data.replace_existing) {
      db.holdings = db.holdings.filter((h: any) => h.account_id !== data.account_id);
    }
    for (const item of data.holdings) {
      const id = ++db.nextId;
      db.holdings.push({
        id,
        account_id: data.account_id,
        ticker: String(item.ticker || "").trim().toUpperCase(),
        name: String(item.name || "").trim(),
        market: item.market || "KR",
        asset_type: item.asset_type || "STOCK",
        sector: "OCR등록",
        quantity: Number(item.quantity) || 0,
        avg_price: Number(item.avg_price) || 0,
        currency: item.currency || "KRW",
        dividend_yield: 0,
        dividend_months: "3,6,9,12",
        memo: "캡처 OCR 등록",
      });
    }
    saveDb(db);
    return { status: "applied", count: data.holdings.length };
  },
};
