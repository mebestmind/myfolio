from typing import Optional, List
from pydantic import BaseModel, Field


class AccountCreate(BaseModel):
    name: str
    broker: str = "미래에셋증권"
    category: str = "직투"  # 직투, 해외주식, 연금저축, IRP, ISA
    owner: str = "본인"     # 본인, 배우자, 자녀
    cash_krw: float = 0
    cash_usd: float = 0
    memo: str = ""


class AccountUpdate(BaseModel):
    name: Optional[str] = None
    broker: Optional[str] = None
    category: Optional[str] = None
    owner: Optional[str] = None
    cash_krw: Optional[float] = None
    cash_usd: Optional[float] = None
    memo: Optional[str] = None


class HoldingCreate(BaseModel):
    account_id: int
    ticker: str
    name: str
    market: str = "KR"           # KR, US
    asset_type: str = "STOCK"    # STOCK, ETF
    sector: str = "기타"
    quantity: float = Field(..., gt=0)
    avg_price: float = Field(..., gt=0)
    currency: str = "KRW"        # KRW, USD
    dividend_yield: float = 0.0
    dividend_months: str = "3,6,9,12"
    memo: str = ""


class HoldingUpdate(BaseModel):
    ticker: Optional[str] = None
    name: Optional[str] = None
    market: Optional[str] = None
    asset_type: Optional[str] = None
    sector: Optional[str] = None
    quantity: Optional[float] = None
    avg_price: Optional[float] = None
    currency: Optional[str] = None
    dividend_yield: Optional[float] = None
    dividend_months: Optional[str] = None
    memo: Optional[str] = None


class OtherAssetCreate(BaseModel):
    category: str  # REAL_ESTATE, CASH, LOAN, GOLD
    name: str
    amount_krw: float
    subtitle: str = ""


class OtherAssetUpdate(BaseModel):
    category: Optional[str] = None
    name: Optional[str] = None
    amount_krw: Optional[float] = None
    subtitle: Optional[str] = None


class NoteCreate(BaseModel):
    category: str = "메모"
    title: str
    content: str
    source: str = ""
    source_url: str = ""
    tags: str = ""


class OcrHoldingItem(BaseModel):
    ticker: str
    name: str
    market: str = "KR"
    asset_type: str = "STOCK"
    quantity: float
    avg_price: float
    currency: str = "KRW"


class OcrApplyRequest(BaseModel):
    account_id: int
    replace_existing: bool = False
    holdings: List[OcrHoldingItem]


class SimulationRequest(BaseModel):
    current_age: int = 45
    target_age: int = 55
    annual_contribution_krw: float = 18_000_000
    expected_return_pct: float = 6.0


class WaterDownRequest(BaseModel):
    current_qty: float
    current_avg_price: float
    current_price: float
    add_qty: Optional[float] = None
    add_amount: Optional[float] = None
    target_avg_price: Optional[float] = None


class StrategyTargetCreate(BaseModel):
    group_name: str = "핵심"
    ticker: str
    name: str
    market: str = "KR"
    target_weight: float = Field(..., gt=0)
    entry_price: float = 0
    dividend_yield: float = 0
    dividend_months: str = "1,2,3,4,5,6,7,8,9,10,11,12"
    thesis: str = ""


class StrategyTargetUpdate(BaseModel):
    group_name: Optional[str] = None
    ticker: Optional[str] = None
    name: Optional[str] = None
    market: Optional[str] = None
    target_weight: Optional[float] = None
    entry_price: Optional[float] = None
    dividend_yield: Optional[float] = None
    dividend_months: Optional[str] = None
    thesis: Optional[str] = None
