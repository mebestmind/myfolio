import json
import os
from typing import List, Tuple
from google import genai
from google.genai import types


OCR_PROMPT = """당신은 한국 증권사 앱(미래에셋 M-STOCK, 메리츠증권, 토스증권, 키움증권, 삼성증권 등)의 잔고 캡처 화면에서 보유 종목 정보를 정확하게 추출하는 금융 데이터 분석기입니다.

이미지에서 보이는 모든 보유 종목을 추출하여 반드시 아래 JSON 배열 형식으로만 응답하세요.
설명 문장이나 마크다운 코드블록 없이 순수 JSON만 반환하세요.

형식:
[
  {
    "ticker": "005930.KS",
    "name": "삼성전자",
    "market": "KR",
    "asset_type": "STOCK",
    "quantity": 100,
    "avg_price": 72000,
    "currency": "KRW"
  }
]

규칙:
- 한국 종목은 6자리 종목코드 뒤에 '.KS'를 붙입니다(코스닥이면 '.KQ', 모르면 '.KS'). 종목코드가 화면에 없어도 유명한 한국 주식/ETF(예: 삼성전자=005930.KS, SK하이닉스=000660.KS, TIGER 미국S&P500=360750.KS 등)는 정확한 코드를 채워 넣으세요.
- 미국 종목은 영문 티커(예: NVDA, AAPL, SCHD, AGNC)를 그대로 넣고 market="US", currency="USD"로 설정하세요.
- ETF/ETN이면 asset_type="ETF", 일반 주식이면 "STOCK"으로 설정하세요.
- quantity(보유수량)와 avg_price(평균매입단가)는 쉼표 없는 숫자(float)로 반환하세요.
"""


def parse_broker_screenshot(image_bytes: bytes, mime_type: str) -> Tuple[List[dict], str]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        # API 키 미설정 시 사용자 안내 메시지와 함께 예시 구조 반환
        return (
            [],
            "GEMINI_API_KEY가 backend/.env에 설정되지 않아 자동 OCR을 실행할 수 없습니다. .env에 키를 넣으면 미래에셋·메리츠 캡처를 자동으로 읽어옵니다.",
        )

    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type or "image/png"),
                OCR_PROMPT,
            ],
        )
        raw_text = (response.text or "").strip()
        # 코드블록 제거 방어 처리
        if raw_text.startswith("```"):
            raw_text = raw_text.split("```")[1]
            if raw_text.startswith("json"):
                raw_text = raw_text[4:]
            raw_text = raw_text.strip()

        parsed = json.loads(raw_text)
        if not isinstance(parsed, list):
            return [], "이미지에서 보유 종목 목록을 찾지 못했습니다."
        return parsed, "인식 완료! 아래 내용을 확인한 뒤 계좌에 반영해 주세요."
    except Exception as e:
        return [], f"OCR 분석 중 오류가 발생했습니다: {str(e)}"
