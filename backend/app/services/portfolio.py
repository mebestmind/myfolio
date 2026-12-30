from typing import Dict, List, Optional
from collections import defaultdict
from ..database import get_conn
from .market import get_quotes_batch, get_usd_krw_rate


def build_portfolio_summary(
    account_id: Optional[int] = None, force_refresh: bool = False
) -> dict:
    usd_krw = get_usd_krw_rate(force_refresh=force_refresh)

    with get_conn() as conn:
        accounts = [dict(r) for r in conn.execute("SELECT * FROM accounts ORDER BY id").fetchall()]
        holdings = [dict(r) for r in conn.execute("SELECT * FROM holdings ORDER BY id").fetchall()]
        others = [dict(r) for r in conn.execute("SELECT * FROM other_assets ORDER BY id").fetchall()]
        settings_rows = conn.execute("SELECT key, value FROM user_settings").fetchall()
        settings = {r["key"]: r["value"] for r in settings_rows}

    tickers = [h["ticker"] for h in holdings]
    quotes = get_quotes_batch(tickers, force_refresh=force_refresh) if tickers else {}

    # 계좌별 집계
    acc_holdings_map: Dict[int, List[dict]] = defaultdict(list)
    for h in holdings:
        q = quotes.get(h["ticker"], {})
        curr_price = q.get("price") or h["avg_price"]
        day_change_pct = q.get("change_pct", 0.0)
        fx = usd_krw if h["currency"] == "USD" else 1.0

        cost_krw = h["quantity"] * h["avg_price"] * fx
        value_krw = h["quantity"] * curr_price * fx
        profit_krw = value_krw - cost_krw
        return_pct = (profit_krw / cost_krw * 100.0) if cost_krw > 0 else 0.0
        annual_div_krw = value_krw * (h.get("dividend_yield", 0.0) / 100.0)

        enriched = {
            **h,
            "current_price": round(curr_price, 2),
            "day_change_pct": round(day_change_pct, 2),
            "cost_krw": round(cost_krw),
            "value_krw": round(value_krw),
            "profit_krw": round(profit_krw),
            "return_pct": round(return_pct, 2),
            "annual_dividend_krw": round(annual_div_krw),
        }
        acc_holdings_map[h["account_id"]].append(enriched)

    enriched_accounts = []
    securities_total = 0.0
    pension_total = 0.0

    for acc in accounts:
        items = acc_holdings_map.get(acc["id"], [])
        stock_val = sum(x["value_krw"] for x in items)
        stock_cost = sum(x["cost_krw"] for x in items)
        cash_val = acc["cash_krw"] + acc["cash_usd"] * usd_krw
        total_val = stock_val + cash_val
        profit_val = stock_val - stock_cost
        ret_pct = (profit_val / stock_cost * 100.0) if stock_cost > 0 else 0.0

        is_pension = acc["category"] in ("연금저축", "IRP")
        if is_pension:
            pension_total += total_val
        else:
            securities_total += total_val

        enriched_accounts.append(
            {
                **acc,
                "is_pension": is_pension,
                "cash_total_krw": round(cash_val),
                "stock_value_krw": round(stock_val),
                "total_value_krw": round(total_val),
                "cost_krw": round(stock_cost),
                "profit_krw": round(profit_val),
                "return_pct": round(ret_pct, 2),
                "holdings_count": len(items),
                "holdings": items,
            }
        )

    # 기타 자산 집계
    real_estate_total = sum(o["amount_krw"] for o in others if o["category"] == "REAL_ESTATE")
    other_cash_total = sum(o["amount_krw"] for o in others if o["category"] == "CASH")
    gold_total = sum(o["amount_krw"] for o in others if o["category"] == "GOLD")
    loan_total = sum(o["amount_krw"] for o in others if o["category"] == "LOAN")

    gross_assets = securities_total + pension_total + real_estate_total + other_cash_total + gold_total
    net_worth = gross_assets - loan_total

    # 자산 구성 도넛 데이터
    allocation_raw = [
        {"name": "증권", "value": round(securities_total), "color": "#2557D6"},
        {"name": "연금", "value": round(pension_total), "color": "#0D9488"},
        {"name": "부동산", "value": round(real_estate_total), "color": "#6366F1"},
        {"name": "예금·현금", "value": round(other_cash_total), "color": "#F59E0B"},
        {"name": "금", "value": round(gold_total), "color": "#EAB308"},
    ]
    asset_allocation = [
        {
            **a,
            "pct": round(a["value"] / gross_assets * 100.0, 1) if gross_assets > 0 else 0.0,
        }
        for a in allocation_raw
        if a["value"] > 0
    ]

    # 내 포트 분석 (계좌 필터 지원)
    filtered_accounts = (
        [a for a in enriched_accounts if a["id"] == account_id]
        if account_id is not None
        else enriched_accounts
    )
    filtered_holdings = [h for a in filtered_accounts for h in a["holdings"]]
    acc_name_map = {a["id"]: a["name"] for a in accounts}

    # 동일 종목 다중 계좌 합산
    merged_map: Dict[str, dict] = {}
    for h in filtered_holdings:
        key = h["ticker"]
        if key not in merged_map:
            merged_map[key] = {
                "ticker": h["ticker"],
                "name": h["name"],
                "market": h["market"],
                "asset_type": h["asset_type"],
                "sector": h["sector"],
                "currency": h["currency"],
                "current_price": h["current_price"],
                "day_change_pct": h["day_change_pct"],
                "total_quantity": 0.0,
                "total_cost_krw": 0.0,
                "total_value_krw": 0.0,
                "annual_dividend_krw": 0.0,
                "dividend_yield": h.get("dividend_yield", 0.0),
                "dividend_months": h.get("dividend_months", "3,6,9,12"),
                "accounts": [],
            }
        m = merged_map[key]
        m["total_quantity"] += h["quantity"]
        m["total_cost_krw"] += h["cost_krw"]
        m["total_value_krw"] += h["value_krw"]
        m["annual_dividend_krw"] += h["annual_dividend_krw"]
        m["accounts"].append(
            {
                "account_id": h["account_id"],
                "account_name": acc_name_map.get(h["account_id"], ""),
                "holding_id": h["id"],
                "quantity": h["quantity"],
                "avg_price": h["avg_price"],
                "value_krw": h["value_krw"],
                "return_pct": h["return_pct"],
            }
        )

    total_stock_val = sum(m["total_value_krw"] for m in merged_map.values())
    total_stock_cost = sum(m["total_cost_krw"] for m in merged_map.values())
    total_profit_krw = total_stock_val - total_stock_cost
    total_return_pct = (total_profit_krw / total_stock_cost * 100.0) if total_stock_cost > 0 else 0.0

    merged_holdings = []
    for m in merged_map.values():
        profit = m["total_value_krw"] - m["total_cost_krw"]
        ret = (profit / m["total_cost_krw"] * 100.0) if m["total_cost_krw"] > 0 else 0.0
        weight = (m["total_value_krw"] / total_stock_val * 100.0) if total_stock_val > 0 else 0.0
        merged_holdings.append(
            {
                **m,
                "total_profit_krw": round(profit),
                "return_pct": round(ret, 2),
                "weight_pct": round(weight, 1),
                "account_count": len(m["accounts"]),
            }
        )
    merged_holdings.sort(key=lambda x: x["total_value_krw"], reverse=True)

    # 섹터/분류별 비중
    sector_map: Dict[str, float] = defaultdict(float)
    type_map: Dict[str, float] = defaultdict(float)
    market_map: Dict[str, float] = defaultdict(float)
    for m in merged_holdings:
        sector_map[m["sector"] or "기타"] += m["total_value_krw"]
        type_map["ETF" if m["asset_type"] == "ETF" else "개별주"] += m["total_value_krw"]
        market_map["미국" if m["market"] == "US" else "국내"] += m["total_value_krw"]

    def _to_dist(d: Dict[str, float]) -> List[dict]:
        items = [
            {
                "name": k,
                "value_krw": round(v),
                "pct": round(v / total_stock_val * 100.0, 1) if total_stock_val > 0 else 0.0,
            }
            for k, v in d.items()
        ]
        items.sort(key=lambda x: x["value_krw"], reverse=True)
        return items

    # 예상 배당금 (월별 분배 포함)
    annual_dividend_krw = sum(m["annual_dividend_krw"] for m in merged_holdings)
    monthly_dividend_krw = annual_dividend_krw / 12.0
    financial_assets = securities_total + pension_total + other_cash_total
    dividend_yield_on_financial = (
        annual_dividend_krw / financial_assets * 100.0 if financial_assets > 0 else 0.0
    )

    # 장기 적립 시뮬레이션 ("이대로 모으면")
    current_age = int(settings.get("current_age", "45"))
    target_age = int(settings.get("target_age", "55"))
    annual_saving = float(settings.get("annual_saving_krw", "18000000"))
    exp_return = float(settings.get("expected_return_pct", "6.0"))
    years = max(1, target_age - current_age)
    r = exp_return / 100.0
    projected = financial_assets
    for _ in range(years):
        projected = (projected + annual_saving) * (1 + r)

    # 손실(물린) 종목 요약 (사용자가 바로 체크할 수 있게!)
    underwater = [
        {
            "ticker": m["ticker"],
            "name": m["name"],
            "return_pct": m["return_pct"],
            "profit_krw": m["total_profit_krw"],
            "value_krw": round(m["total_value_krw"]),
            "weight_pct": m["weight_pct"],
            "current_price": m["current_price"],
            "currency": m["currency"],
        }
        for m in merged_holdings
        if m["return_pct"] < 0
    ]
    underwater.sort(key=lambda x: x["return_pct"])

    return {
        "user_name": settings.get("user_name", "투자자"),
        "usd_krw": round(usd_krw, 2),
        "net_worth_krw": round(net_worth),
        "gross_assets_krw": round(gross_assets),
        "total_debt_krw": round(loan_total),
        "securities_total_krw": round(securities_total),
        "pension_total_krw": round(pension_total),
        "asset_allocation": asset_allocation,
        "accounts": enriched_accounts,
        "other_assets": others,
        "portfolio_analysis": {
            "account_count": len(filtered_accounts),
            "holding_count": len(merged_holdings),
            "total_value_krw": round(total_stock_val),
            "total_cost_krw": round(total_stock_cost),
            "total_profit_krw": round(total_profit_krw),
            "total_return_pct": round(total_return_pct, 2),
            "holdings": merged_holdings,
            "by_sector": _to_dist(sector_map),
            "by_type": _to_dist(type_map),
            "by_market": _to_dist(market_map),
            "underwater_holdings": underwater,
        },
        "dividend_summary": {
            "annual_krw": round(annual_dividend_krw),
            "monthly_krw": round(monthly_dividend_krw),
            "after_tax_monthly_krw": round(monthly_dividend_krw * 0.846),
            "yield_on_financial_pct": round(dividend_yield_on_financial, 2),
        },
        "projection": {
            "current_age": current_age,
            "target_age": target_age,
            "years": years,
            "annual_saving_krw": round(annual_saving),
            "expected_return_pct": exp_return,
            "projected_krw": round(projected),
        },
    }
