from typing import Optional
from fastapi import APIRouter, HTTPException
from ..database import get_conn
from ..models import (
    AccountCreate,
    AccountUpdate,
    HoldingCreate,
    HoldingUpdate,
    OtherAssetCreate,
    OtherAssetUpdate,
    WaterDownRequest,
)
from ..services.portfolio import build_portfolio_summary

router = APIRouter(prefix="/api/assets", tags=["assets"])


@router.get("/summary")
def get_summary(account_id: Optional[int] = None, refresh: bool = False):
    return build_portfolio_summary(account_id=account_id, force_refresh=refresh)


@router.post("/accounts")
def create_account(payload: AccountCreate):
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO accounts (name, broker, category, owner, cash_krw, cash_usd, memo)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.name,
                payload.broker,
                payload.category,
                payload.owner,
                payload.cash_krw,
                payload.cash_usd,
                payload.memo,
            ),
        )
        return {"id": cur.lastrowid, "status": "created"}


@router.put("/accounts/{account_id}")
def update_account(account_id: int, payload: AccountUpdate):
    fields = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not fields:
        return {"status": "no_changes"}
    set_clause = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [account_id]
    with get_conn() as conn:
        cur = conn.execute(f"UPDATE accounts SET {set_clause} WHERE id = ?", values)
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="계좌를 찾을 수 없습니다.")
    return {"status": "updated"}


@router.delete("/accounts/{account_id}")
def delete_account(account_id: int):
    with get_conn() as conn:
        conn.execute("DELETE FROM accounts WHERE id = ?", (account_id,))
    return {"status": "deleted"}


@router.post("/holdings")
def create_holding(payload: HoldingCreate):
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO holdings (
                account_id, ticker, name, market, asset_type, sector,
                quantity, avg_price, currency, dividend_yield, dividend_months, memo
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.account_id,
                payload.ticker.strip().upper(),
                payload.name.strip(),
                payload.market,
                payload.asset_type,
                payload.sector,
                payload.quantity,
                payload.avg_price,
                payload.currency,
                payload.dividend_yield,
                payload.dividend_months,
                payload.memo,
            ),
        )
        return {"id": cur.lastrowid, "status": "created"}


@router.put("/holdings/{holding_id}")
def update_holding(holding_id: int, payload: HoldingUpdate):
    fields = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not fields:
        return {"status": "no_changes"}
    set_clause = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [holding_id]
    with get_conn() as conn:
        cur = conn.execute(
            f"UPDATE holdings SET {set_clause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            values,
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="보유 종목을 찾을 수 없습니다.")
    return {"status": "updated"}


@router.delete("/holdings/{holding_id}")
def delete_holding(holding_id: int):
    with get_conn() as conn:
        conn.execute("DELETE FROM holdings WHERE id = ?", (holding_id,))
    return {"status": "deleted"}


@router.post("/others")
def create_other_asset(payload: OtherAssetCreate):
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO other_assets (category, name, amount_krw, subtitle) VALUES (?, ?, ?, ?)",
            (payload.category, payload.name, payload.amount_krw, payload.subtitle),
        )
        return {"id": cur.lastrowid, "status": "created"}


@router.put("/others/{asset_id}")
def update_other_asset(asset_id: int, payload: OtherAssetUpdate):
    fields = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not fields:
        return {"status": "no_changes"}
    set_clause = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [asset_id]
    with get_conn() as conn:
        conn.execute(
            f"UPDATE other_assets SET {set_clause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            values,
        )
    return {"status": "updated"}


@router.delete("/others/{asset_id}")
def delete_other_asset(asset_id: int):
    with get_conn() as conn:
        conn.execute("DELETE FROM other_assets WHERE id = ?", (asset_id,))
    return {"status": "deleted"}


@router.post("/water-down")
def calculate_water_down(req: WaterDownRequest):
    """물타기(추가 매수) 평단가 및 목표 평단가 도달 필요 금액 계산"""
    cur_total = req.current_qty * req.current_avg_price
    cur_val = req.current_qty * req.current_price
    cur_return_pct = ((req.current_price - req.current_avg_price) / req.current_avg_price * 100.0) if req.current_avg_price > 0 else 0.0

    result = {
        "current_return_pct": round(cur_return_pct, 2),
        "break_even_gain_needed_pct": round(((req.current_avg_price - req.current_price) / req.current_price * 100.0), 2)
        if req.current_price > 0 and req.current_avg_price > req.current_price
        else 0.0,
    }

    # 1) 추가 매수 수량 또는 금액 기준 신 평단가 계산
    add_qty = req.add_qty
    if add_qty is None and req.add_amount is not None and req.current_price > 0:
        add_qty = req.add_amount / req.current_price

    if add_qty is not None and add_qty > 0:
        add_amt = add_qty * req.current_price
        new_qty = req.current_qty + add_qty
        new_avg = (cur_total + add_amt) / new_qty
        new_ret = ((req.current_price - new_avg) / new_avg * 100.0) if new_avg > 0 else 0.0
        result["after_buy"] = {
            "add_qty": round(add_qty, 4),
            "add_amount": round(add_amt, 2),
            "new_qty": round(new_qty, 4),
            "new_avg_price": round(new_avg, 2),
            "new_return_pct": round(new_ret, 2),
            "new_break_even_gain_pct": round(((new_avg - req.current_price) / req.current_price * 100.0), 2)
            if req.current_price > 0 and new_avg > req.current_price
            else 0.0,
        }

    # 2) 목표 평단가 도달에 필요한 수량/금액 계산
    if req.target_avg_price is not None and req.current_price < req.target_avg_price < req.current_avg_price:
        needed_qty = (req.current_qty * (req.current_avg_price - req.target_avg_price)) / (
            req.target_avg_price - req.current_price
        )
        result["for_target_avg"] = {
            "target_avg_price": req.target_avg_price,
            "needed_qty": round(needed_qty, 2),
            "needed_amount": round(needed_qty * req.current_price, 2),
        }

    return result
