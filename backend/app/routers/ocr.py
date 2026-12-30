from fastapi import APIRouter, File, UploadFile
from ..database import get_conn
from ..models import OcrApplyRequest
from ..services.ocr import parse_broker_screenshot

router = APIRouter(prefix="/api/ocr", tags=["ocr"])


@router.post("/parse")
async def parse_screenshot(file: UploadFile = File(...)):
    image_bytes = await file.read()
    items, message = parse_broker_screenshot(image_bytes, file.content_type or "image/png")
    return {"holdings": items, "message": message}


@router.post("/apply")
def apply_ocr_holdings(payload: OcrApplyRequest):
    with get_conn() as conn:
        if payload.replace_existing:
            conn.execute("DELETE FROM holdings WHERE account_id = ?", (payload.account_id,))

        for item in payload.holdings:
            conn.execute(
                """
                INSERT INTO holdings (
                    account_id, ticker, name, market, asset_type, sector,
                    quantity, avg_price, currency
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.account_id,
                    item.ticker.strip().upper(),
                    item.name.strip(),
                    item.market,
                    item.asset_type,
                    "OCR등록",
                    item.quantity,
                    item.avg_price,
                    item.currency,
                ),
            )
    return {"status": "applied", "count": len(payload.holdings)}
