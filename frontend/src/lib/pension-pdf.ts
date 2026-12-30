/**
 * 하이브리드 연금·증권 PDF 파서
 * 1) 브라우저에서 pdfjs-dist로 텍스트 레이어를 우선 로컬 파싱 (비용 0원, 개인정보 외부 미전송)
 * 2) 스캔본/이미지 PDF 등 로컬 파싱 불가 페이지만 <canvas> 이미지로 렌더링해 /api/ocr AI 폴백 호출
 * 3) '외 N건'으로 생략된 상품명은 임의로 추측하지 않고 경고로 명시
 */

export interface ParsedHolding {
  ticker: string;
  name: string;
  market: "KR" | "US";
  asset_type: "STOCK" | "ETF";
  quantity: number;
  avg_price: number;
  currency: "KRW" | "USD";
}

export interface PdfParseResult {
  holdings: ParsedHolding[];
  warnings: string[];
  stats: {
    totalPages: number;
    localParsedPages: number;
    aiFallbackPages: number;
  };
}

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_PAGES = 10;

function parseNumber(raw: string): number {
  const n = Number(String(raw || "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

/**
 * PDF 텍스트 줄에서 국내/해외 보유 종목 후보를 추출하는 로컬 휴리스틱 파서
 * 예: "360750 TIGER 미국S&P500 120 18,500" 또는 "삼성전자 (005930) 50주 72,000원"
 */
export function extractHoldingsFromText(pageText: string): {
  holdings: ParsedHolding[];
  truncatedNotes: string[];
} {
  const holdings: ParsedHolding[] = [];
  const truncatedNotes: string[] = [];

  const lines = pageText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  for (const line of lines) {
    // '외 N건' 축약 표기는 종목을 추측하지 않고 경고만 기록
    if (/외\s*\d+\s*건/.test(line)) {
      truncatedNotes.push(line.slice(0, 60));
      continue;
    }

    // 패턴 1: 6자리 국내 종목코드가 포함된 줄 (예: 005930, 360750, 0074K0 등)
    const krMatch = line.match(/\b([0-9]{5}[0-9A-Z])\b/);
    if (krMatch) {
      const code = krMatch[1];
      const withoutCode = line.replace(krMatch[0], " ").trim();
      const nums = [...withoutCode.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/g)]
        .map((m) => parseNumber(m[1]))
        .filter((n) => n > 0);

      // 수량과 단가(또는 평가금액) 최소 2개 숫자 필요
      if (nums.length >= 2) {
        const namePart = withoutCode
          .replace(/[()[\]]/g, " ")
          .replace(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(주|원|%|KRW)?/g, " ")
          .replace(/\s+/g, " ")
          .trim();

        const qty = nums[0];
        const price = nums[1];
        if (namePart.length >= 2 && qty > 0 && price > 0) {
          const isEtf = /ETF|TIGER|KODEX|ACE|RISE|SOL|KBSTAR|ARIRANG|HANARO|PLUS|TIMEFOLIO/i.test(
            namePart
          );
          holdings.push({
            ticker: `${code}.KS`,
            name: namePart.slice(0, 40),
            market: "KR",
            asset_type: isEtf ? "ETF" : "STOCK",
            quantity: qty,
            avg_price: price,
            currency: "KRW",
          });
        }
      }
      continue;
    }

    // 패턴 2: 미국 티커 (예: NVDA 10 135.50 USD)
    const usMatch = line.match(/\b([A-Z]{2,5})\b.*?\b(\d+(?:\.\d+)?)\s*(?:주)?\s+(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:USD|\$)/i);
    if (usMatch) {
      const ticker = usMatch[1].toUpperCase();
      const qty = parseNumber(usMatch[2]);
      const price = parseNumber(usMatch[3]);
      if (qty > 0 && price > 0 && !["USD", "KRW", "ETF", "IRP"].includes(ticker)) {
        holdings.push({
          ticker,
          name: ticker,
          market: "US",
          asset_type: ["SPY", "QQQ", "SCHD", "VOO", "VTI", "JEPI", "JEPQ", "TLT"].includes(ticker)
            ? "ETF"
            : "STOCK",
          quantity: qty,
          avg_price: price,
          currency: "USD",
        });
      }
    }
  }

  return { holdings, truncatedNotes };
}

async function renderPageToJpegFile(page: any, pageNum: number): Promise<File> {
  const viewport = page.getViewport({ scale: 1.75 });
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("캔버스 컨텍스트를 생성할 수 없습니다.");

  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);

  await page.render({ canvasContext: ctx, viewport }).promise;

  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("PDF 페이지 이미지 변환 실패"))),
      "image/jpeg",
      0.85
    );
  });

  canvas.width = 0;
  canvas.height = 0;
  return new File([blob], `pension-page-${pageNum}.jpg`, { type: "image/jpeg" });
}

export async function parsePensionPdf(
  file: File,
  options: {
    onProgress?: (status: string) => void;
    onAiFallback: (imageFile: File, pageNum: number) => Promise<{ holdings?: ParsedHolding[]; message?: string }>;
  }
): Promise<PdfParseResult> {
  if (!file.size || file.size > MAX_PDF_BYTES) {
    throw new Error("PDF 파일 크기는 10MB 이하만 지원합니다.");
  }

  options.onProgress?.("PDF 엔진 불러오는 중...");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const bytes = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const pdf = await loadingTask.promise;

  const totalPages = Math.min(pdf.numPages, MAX_PAGES);
  const warnings: string[] = [];
  if (pdf.numPages > MAX_PAGES) {
    warnings.push(`총 ${pdf.numPages}페이지 중 앞 ${MAX_PAGES}페이지만 분석했습니다.`);
  }

  const merged = new Map<string, ParsedHolding>();
  let localParsedPages = 0;
  let aiFallbackPages = 0;

  for (let p = 1; p <= totalPages; p++) {
    options.onProgress?.(`PDF ${p}/${totalPages}페이지 로컬 텍스트 파싱 중...`);
    const page = await pdf.getPage(p);
    const textContent = await page.getTextContent();

    // 같은 Y좌표 항목들을 줄 단위로 재구성
    const rows = new Map<number, string[]>();
    for (const item of textContent.items as any[]) {
      const str = typeof item.str === "string" ? item.str.trim() : "";
      if (!str) continue;
      const y = Math.round((item.transform?.[5] || 0) / 4) * 4;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y)!.push(str);
    }
    const pageText = [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, cols]) => cols.join(" "))
      .join("\n");

    const { holdings: localItems, truncatedNotes } = extractHoldingsFromText(pageText);
    for (const note of truncatedNotes) {
      warnings.push(`'외 N건' 축약 항목은 종목을 추측하지 않았습니다: ${note}`);
    }

    if (localItems.length > 0) {
      localParsedPages += 1;
      for (const h of localItems) {
        merged.set(`${h.ticker}::${h.name}`, h);
      }
    } else {
      // 텍스트가 없거나 종목 추출이 안 된 페이지만 이미지로 변환해 AI OCR 폴백
      aiFallbackPages += 1;
      options.onProgress?.(`PDF ${p}/${totalPages}페이지 AI OCR 폴백 분석 중...`);
      const imgFile = await renderPageToJpegFile(page, p);
      const aiRes = await options.onAiFallback(imgFile, p);
      for (const h of aiRes.holdings || []) {
        merged.set(`${h.ticker}::${h.name}`, h);
      }
      if ((!aiRes.holdings || aiRes.holdings.length === 0) && aiRes.message) {
        warnings.push(`${p}페이지 AI OCR: ${aiRes.message}`);
      }
    }
  }

  return {
    holdings: [...merged.values()],
    warnings: [...new Set(warnings)],
    stats: {
      totalPages,
      localParsedPages,
      aiFallbackPages,
    },
  };
}
