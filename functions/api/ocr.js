// Cloudflare Pages Function: POST /api/ocr
const OCR_PROMPT = `당신은 한국 증권사 앱(미래에셋 M-STOCK, 메리츠증권, 토스증권, 키움증권, 삼성증권 등)의 잔고 캡처 화면에서 보유 종목 정보를 정확하게 추출하는 금융 데이터 분석기입니다.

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
]`;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function onRequestPost(context) {
  const apiKey = (context.env?.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return new Response(
      JSON.stringify({
        holdings: [],
        message:
          "Cloudflare Pages 환경변수에 GEMINI_API_KEY를 등록하면 미래에셋·메리츠 잔고 캡처를 자동으로 읽어옵니다.",
      }),
      { headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const formData = await context.request.formData();
    const file = formData.get("file");
    if (!file || typeof file.arrayBuffer !== "function") {
      return new Response(
        JSON.stringify({ holdings: [], message: "이미지 파일이 첨부되지 않았습니다." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const buf = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buf);
    const mimeType = file.type || "image/png";

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const resp = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { inline_data: { mime_type: mimeType, data: base64 } },
              { text: OCR_PROMPT },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
        },
      }),
    });

    const data = await resp.json();
    if (!resp.ok || data?.error) {
      const apiMsg = data?.error?.message || `HTTP ${resp.status}`;
      return new Response(
        JSON.stringify({
          holdings: [],
          message: `Gemini API 오류: ${apiMsg}`,
        }),
        { status: 502, headers: { "Content-Type": "application/json" } }
      );
    }

    let rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    rawText = rawText.trim();
    if (rawText.startsWith("```")) {
      rawText = rawText.split("```")[1] || "";
      if (rawText.startsWith("json")) rawText = rawText.slice(4);
      rawText = rawText.trim();
    }
    const arrMatch = rawText.match(/\[[\s\S]*\]/);
    if (arrMatch) rawText = arrMatch[0];

    if (!rawText) {
      return new Response(
        JSON.stringify({
          holdings: [],
          message: "이미지에서 텍스트를 읽지 못했습니다. 종목명·수량·평단가가 선명한 PNG/JPG 캡처로 다시 시도해 주세요.",
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed)) {
      return new Response(
        JSON.stringify({ holdings: [], message: "이미지에서 보유 종목을 찾지 못했습니다." }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        holdings: parsed,
        message: "인식 완료! 아래 내용을 확인한 뒤 계좌에 반영해 주세요.",
      }),
      { headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ holdings: [], message: `OCR 분석 오류: ${err?.message || err}` }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
