from collections import defaultdict
from fastapi import APIRouter, HTTPException
from ..database import get_conn
from ..models import StrategyTargetCreate, StrategyTargetUpdate
from ..services.market import get_quotes_batch

router = APIRouter(prefix="/api/strategy", tags=["strategy"])


@router.get("/portfolios")
def get_strategy_portfolios():
    with get_conn() as conn:
        ports = [dict(r) for r in conn.execute("SELECT * FROM strategy_portfolios ORDER BY id").fetchall()]
        targets = [dict(r) for r in conn.execute("SELECT * FROM strategy_targets ORDER BY id").fetchall()]

    tickers = [t["ticker"] for t in targets]
    quotes = get_quotes_batch(tickers) if tickers else {}

    by_port = defaultdict(list)
    for t in targets:
        q = quotes.get(t["ticker"], {})
        curr = q.get("price") or t["entry_price"]
        entry = t["entry_price"] or curr
        ret_pct = ((curr - entry) / entry * 100.0) if entry > 0 else 0.0
        by_port[t["portfolio_id"]].append(
            {
                **t,
                "current_price": round(curr, 2),
                "return_pct": round(ret_pct, 2),
            }
        )

    result = []
    for p in ports:
        items = by_port.get(p["id"], [])
        total_w = sum(x["target_weight"] for x in items) or 100.0
        weighted_ret = sum((x["target_weight"] / total_w) * x["return_pct"] for x in items)
        avg_div_yield = sum((x["target_weight"] / total_w) * x["dividend_yield"] for x in items)
        result.append(
            {
                **p,
                "weighted_return_pct": round(weighted_ret, 2),
                "expected_dividend_yield_pct": round(avg_div_yield, 2),
                "targets": items,
            }
        )
    return result


@router.get("/dividend-calc")
def calculate_dividend_schedule(investment_krw: float = 50_000_000):
    """현금배당 전략 포트폴리오 기준 1~12월 월별 예상 분배금 계산"""
    with get_conn() as conn:
        div_port = conn.execute(
            "SELECT * FROM strategy_portfolios WHERE kind = 'DIVIDEND' LIMIT 1"
        ).fetchone()
        if not div_port:
            return {"monthly": [], "annual_krw": 0, "monthly_avg_krw": 0, "after_tax_monthly_krw": 0}
        targets = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM strategy_targets WHERE portfolio_id = ?", (div_port["id"],)
            ).fetchall()
        ]

    total_w = sum(t["target_weight"] for t in targets) or 100.0
    # 1~12월 누적 막대 차트 데이터
    months_data = []
    for m in range(1, 13):
        entry = {"month": m, "label": f"{m}월", "total_krw": 0.0, "breakdown": []}
        for t in targets:
            pay_months = [int(x.strip()) for x in (t["dividend_months"] or "").split(",") if x.strip().isdigit()]
            if m in pay_months:
                alloc = investment_krw * (t["target_weight"] / total_w)
                annual_div = alloc * (t["dividend_yield"] / 100.0)
                per_payment = annual_div / len(pay_months)
                entry["total_krw"] += per_payment
                entry["breakdown"].append(
                    {
                        "ticker": t["ticker"],
                        "name": t["name"],
                        "amount_krw": round(per_payment),
                    }
                )
        entry["total_krw"] = round(entry["total_krw"])
        months_data.append(entry)

    annual_krw = sum(x["total_krw"] for x in months_data)
    monthly_avg = annual_krw / 12.0
    return {
        "investment_krw": round(investment_krw),
        "annual_krw": round(annual_krw),
        "monthly_avg_krw": round(monthly_avg),
        "after_tax_monthly_krw": round(monthly_avg * 0.846),
        "monthly": months_data,
        "targets": targets,
    }


@router.post("/portfolios/{portfolio_id}/targets")
def create_strategy_target(portfolio_id: int, payload: StrategyTargetCreate):
    with get_conn() as conn:
        port = conn.execute(
            "SELECT id FROM strategy_portfolios WHERE id = ?", (portfolio_id,)
        ).fetchone()
        if not port:
            raise HTTPException(status_code=404, detail="전략 포트폴리오를 찾을 수 없습니다.")
        cur = conn.execute(
            """
            INSERT INTO strategy_targets (
                portfolio_id, group_name, ticker, name, market,
                target_weight, entry_price, dividend_yield, dividend_months, thesis
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                portfolio_id,
                payload.group_name.strip() or "핵심",
                payload.ticker.strip().upper(),
                payload.name.strip(),
                payload.market,
                payload.target_weight,
                payload.entry_price,
                payload.dividend_yield,
                payload.dividend_months.strip() or "1,2,3,4,5,6,7,8,9,10,11,12",
                payload.thesis.strip(),
            ),
        )
        return {"id": cur.lastrowid, "status": "created"}


@router.put("/targets/{target_id}")
def update_strategy_target(target_id: int, payload: StrategyTargetUpdate):
    fields = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not fields:
        return {"status": "no_changes"}
    if "ticker" in fields:
        fields["ticker"] = fields["ticker"].strip().upper()
    set_clause = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [target_id]
    with get_conn() as conn:
        cur = conn.execute(
            f"UPDATE strategy_targets SET {set_clause} WHERE id = ?", values
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="전략 종목을 찾을 수 없습니다.")
    return {"status": "updated"}


@router.delete("/targets/{target_id}")
def delete_strategy_target(target_id: int):
    with get_conn() as conn:
        conn.execute("DELETE FROM strategy_targets WHERE id = ?", (target_id,))
    return {"status": "deleted"}
