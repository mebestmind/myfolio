from fastapi import APIRouter
from ..services.market import get_market_indices, get_quote, search_symbols

router = APIRouter(prefix="/api/market", tags=["market"])


@router.get("/indices")
def market_indices(refresh: bool = False):
    return {"indices": get_market_indices(force_refresh=refresh)}


@router.get("/search")
def market_search(q: str = ""):
    return {"results": search_symbols(q)}


@router.get("/quote/{ticker}")
def market_quote(ticker: str, refresh: bool = False):
    return get_quote(ticker.upper(), force_refresh=refresh)


@router.get("/macro-summary")
def macro_summary():
    """Phase 1 기본 매크로 3축 요약 & FOMC 현황 (Phase 4에서 FRED 실시간 자동 연동 확장)"""
    indices = {x["ticker"]: x for x in get_market_indices()}
    return {
        "updated_at": "실시간 시세 + 거시지표 요약",
        "fomc": {
            "target_range": "4.25 - 4.50%",
            "effective_rate": "4.33%",
            "us2y": "4.28%",
            "us10y": "4.52%",
            "next_meeting": "다음 FOMC 일정 (FRED 연동 예정)",
        },
        "axes": [
            {
                "name": "유동성",
                "subtitle": "연준자산 · 금융여건(NFCI)",
                "status": "우호",
                "sigma": -0.05,
                "favorable": 3,
                "unfavorable": 2,
            },
            {
                "name": "금리",
                "subtitle": "미국채 10년 · 회사채 스프레드",
                "status": "중립",
                "sigma": -0.22,
                "favorable": 2,
                "unfavorable": 2,
            },
            {
                "name": "이익",
                "subtitle": "실질 기업이익 · 성장 · 고용",
                "status": "우호",
                "sigma": 0.04,
                "favorable": 3,
                "unfavorable": 1,
            },
        ],
        "key_indicators": [
            {"group": "위험선호", "name": "VIX 공포지수", "value": f"{indices.get('^VIX', {}).get('price', 15.8):.2f}", "change": f"{indices.get('^VIX', {}).get('change_pct', 0):+.2f}%", "alert": False},
            {"group": "반도체", "name": "필라델피아 반도체(SOX)", "value": f"{indices.get('^SOX', {}).get('price', 5120):,.0f}", "change": f"{indices.get('^SOX', {}).get('change_pct', 0):+.2f}%", "alert": False},
            {"group": "환율", "name": "원/달러 환율", "value": f"{indices.get('KRW=X', {}).get('price', 1430):,.1f}원", "change": f"{indices.get('KRW=X', {}).get('change_pct', 0):+.2f}%", "alert": True},
            {"group": "미국지수", "name": "S&P 500", "value": f"{indices.get('^GSPC', {}).get('price', 6050):,.1f}", "change": f"{indices.get('^GSPC', {}).get('change_pct', 0):+.2f}%", "alert": False},
            {"group": "국내지수", "name": "코스피 (KOSPI)", "value": f"{indices.get('^KS11', {}).get('price', 2480):,.1f}", "change": f"{indices.get('^KS11', {}).get('change_pct', 0):+.2f}%", "alert": False},
            {"group": "국내지수", "name": "코스닥 (KOSDAQ)", "value": f"{indices.get('^KQ11', {}).get('price', 695):,.1f}", "change": f"{indices.get('^KQ11', {}).get('change_pct', 0):+.2f}%", "alert": False},
        ],
    }
