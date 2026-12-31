// 브라우저 localStorage 기반 영구 저장소 + /api/user-store 클라우드 자동 동기화
import { scheduleServerPush } from "./sync";

const STORAGE_KEY = "myfolio_db_v1";

export const POPULAR_SYMBOLS = [
  { ticker: "005930.KS", name: "삼성전자", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "반도체" },
  { ticker: "000660.KS", name: "SK하이닉스", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "반도체" },
  { ticker: "005380.KS", name: "현대차", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "자동차" },
  { ticker: "035420.KS", name: "NAVER", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "IT/플랫폼" },
  { ticker: "035720.KS", name: "카카오", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "IT/플랫폼" },
  { ticker: "009150.KS", name: "삼성전기", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "IT부품" },
  { ticker: "018260.KS", name: "삼성에스디에스", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "데이터센터" },
  { ticker: "108490.KQ", name: "로보티즈", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "피지컬AI" },
  { ticker: "373220.KS", name: "LG에너지솔루션", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "2차전지" },
  { ticker: "006400.KS", name: "삼성SDI", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "2차전지" },
  { ticker: "012450.KS", name: "한화에어로스페이스", market: "KR", asset_type: "STOCK", currency: "KRW", sector: "방산" },
  { ticker: "069500.KS", name: "KODEX 200", market: "KR", asset_type: "ETF", currency: "KRW", sector: "국내지수" },
  { ticker: "360750.KS", name: "TIGER 미국S&P500", market: "KR", asset_type: "ETF", currency: "KRW", sector: "미국지수" },
  { ticker: "133690.KS", name: "TIGER 미국나스닥100", market: "KR", asset_type: "ETF", currency: "KRW", sector: "미국지수" },
  { ticker: "360200.KS", name: "ACE 미국S&P500", market: "KR", asset_type: "ETF", currency: "KRW", sector: "미국지수" },
  { ticker: "441680.KS", name: "TIGER 미국배당다우존스", market: "KR", asset_type: "ETF", currency: "KRW", sector: "배당ETF" },
  { ticker: "472150.KS", name: "TIGER 배당커버드콜액티브", market: "KR", asset_type: "ETF", currency: "KRW", sector: "배당ETF" },
  { ticker: "488770.KS", name: "KODEX 머니마켓액티브", market: "KR", asset_type: "ETF", currency: "KRW", sector: "채권/MMF" },
  { ticker: "ANT", name: "앤스로픽 (Anthropic)", market: "US", asset_type: "STOCK", currency: "USD", sector: "LLM" },
  { ticker: "NVDA", name: "엔비디아 (NVIDIA)", market: "US", asset_type: "STOCK", currency: "USD", sector: "AI/반도체" },
  { ticker: "NET", name: "클라우드플레어 (Cloudflare)", market: "US", asset_type: "STOCK", currency: "USD", sector: "AI 인프라 SW" },
  { ticker: "TEM", name: "템퍼스 AI (Tempus AI)", market: "US", asset_type: "STOCK", currency: "USD", sector: "AI응용" },
  { ticker: "TXG", name: "10X 제노믹스 (10x Genomics)", market: "US", asset_type: "STOCK", currency: "USD", sector: "AI응용" },
  { ticker: "AAPL", name: "애플 (Apple)", market: "US", asset_type: "STOCK", currency: "USD", sector: "빅테크" },
  { ticker: "MSFT", name: "마이크로소프트 (Microsoft)", market: "US", asset_type: "STOCK", currency: "USD", sector: "빅테크" },
  { ticker: "AMZN", name: "아마존 (Amazon)", market: "US", asset_type: "STOCK", currency: "USD", sector: "빅테크" },
  { ticker: "GOOGL", name: "알파벳 (Google)", market: "US", asset_type: "STOCK", currency: "USD", sector: "빅테크" },
  { ticker: "TSLA", name: "테슬라 (Tesla)", market: "US", asset_type: "STOCK", currency: "USD", sector: "전기차/AI" },
  { ticker: "META", name: "메타 (Meta)", market: "US", asset_type: "STOCK", currency: "USD", sector: "빅테크" },
  { ticker: "AVGO", name: "브로드컴 (Broadcom)", market: "US", asset_type: "STOCK", currency: "USD", sector: "AI/반도체" },
  { ticker: "PLTR", name: "팔란티어 (Palantir)", market: "US", asset_type: "STOCK", currency: "USD", sector: "AI/SW" },
  { ticker: "SPY", name: "SPDR S&P 500 ETF", market: "US", asset_type: "ETF", currency: "USD", sector: "미국지수" },
  { ticker: "QQQ", name: "Invesco QQQ Trust", market: "US", asset_type: "ETF", currency: "USD", sector: "미국지수" },
  { ticker: "SCHD", name: "Schwab US Dividend Equity", market: "US", asset_type: "ETF", currency: "USD", sector: "배당ETF" },
  { ticker: "JEPI", name: "JPMorgan Equity Premium", market: "US", asset_type: "ETF", currency: "USD", sector: "배당ETF" },
  { ticker: "AGNC", name: "AGNC Investment", market: "US", asset_type: "STOCK", currency: "USD", sector: "리츠/배당" },
  { ticker: "O", name: "Realty Income", market: "US", asset_type: "STOCK", currency: "USD", sector: "리츠/배당" },
];

export const FALLBACK_QUOTES: Record<string, { price: number; change_pct: number; currency: string }> = {
  "KRW=X": { price: 1336.5, change_pct: 0.15, currency: "KRW" },
  "^GSPC": { price: 6050.0, change_pct: 0.67, currency: "USD" },
  "^IXIC": { price: 19850.0, change_pct: 0.66, currency: "USD" },
  "^DJI": { price: 43800.0, change_pct: 0.69, currency: "USD" },
  "^SOX": { price: 5120.0, change_pct: -0.78, currency: "USD" },
  "^KS11": { price: 5210.4, change_pct: 1.39, currency: "KRW" },
  "^KQ11": { price: 980.0, change_pct: 0.72, currency: "KRW" },
  "^VIX": { price: 15.8, change_pct: -3.66, currency: "USD" },
  "005930.KS": { price: 180000, change_pct: 0.73, currency: "KRW" },
  "000660.KS": { price: 198000, change_pct: 1.42, currency: "KRW" },
  "009150.KS": { price: 132000, change_pct: 0.76, currency: "KRW" },
  NVDA: { price: 138.5, change_pct: 1.69, currency: "USD" },
  SCHD: { price: 28.4, change_pct: 0.71, currency: "USD" },
  AGNC: { price: 9.65, change_pct: 0.52, currency: "USD" },
  "360750.KS": { price: 24500, change_pct: -0.24, currency: "KRW" },
  "133690.KS": { price: 129500, change_pct: 1.17, currency: "KRW" },
  "441680.KS": { price: 12450, change_pct: 0.4, currency: "KRW" },
  "472150.KS": { price: 13150, change_pct: 0.54, currency: "KRW" },
  "069500.KS": { price: 33900, change_pct: 0.74, currency: "KRW" },
  "488770.KS": { price: 102400, change_pct: 0.02, currency: "KRW" },
};

function createInitialDb() {
  return {
    nextId: 100,
    settings: {
      user_name: "투자자",
      current_age: 45,
      target_age: 55,
      annual_saving_krw: 18_000_000,
      expected_return_pct: 6.0,
    },
    accounts: [
      { id: 1, name: "메리츠 직투", broker: "메리츠증권", category: "직투", owner: "본인", cash_krw: 3500000, cash_usd: 0, memo: "Super365 국내주식" },
      { id: 2, name: "메리츠 해외주식", broker: "메리츠증권", category: "해외주식", owner: "본인", cash_krw: 0, cash_usd: 1200, memo: "Super365 미국주식" },
      { id: 3, name: "미래에셋 연금저축", broker: "미래에셋증권", category: "연금저축", owner: "본인", cash_krw: 2400000, cash_usd: 0, memo: "세액공제·배당 ETF" },
      { id: 4, name: "미래에셋 ISA", broker: "미래에셋증권", category: "ISA", owner: "본인", cash_krw: 1100000, cash_usd: 0, memo: "중개형 ISA" },
      { id: 5, name: "미래에셋 IRP", broker: "미래에셋증권", category: "IRP", owner: "본인", cash_krw: 1800000, cash_usd: 0, memo: "퇴직연금" },
    ],
    holdings: [
      { id: 1, account_id: 1, ticker: "005930.KS", name: "삼성전자", market: "KR", asset_type: "STOCK", sector: "반도체", quantity: 250, avg_price: 74500, currency: "KRW", dividend_yield: 2.1, dividend_months: "4,5,8,11", memo: "장기 보유" },
      { id: 2, account_id: 1, ticker: "000660.KS", name: "SK하이닉스", market: "KR", asset_type: "STOCK", sector: "반도체", quantity: 60, avg_price: 198000, currency: "KRW", dividend_yield: 0.8, dividend_months: "4,5,8,11", memo: "HBM 핵심" },
      { id: 3, account_id: 1, ticker: "009150.KS", name: "삼성전기", market: "KR", asset_type: "STOCK", sector: "IT부품", quantity: 45, avg_price: 148000, currency: "KRW", dividend_yield: 1.1, dividend_months: "4", memo: "AI 서버 MLCC" },
      { id: 4, account_id: 2, ticker: "NVDA", name: "엔비디아", market: "US", asset_type: "STOCK", sector: "AI/반도체", quantity: 85, avg_price: 134.5, currency: "USD", dividend_yield: 0.03, dividend_months: "3,6,9,12", memo: "AI GPU 1위" },
      { id: 5, account_id: 2, ticker: "SCHD", name: "Schwab US Dividend", market: "US", asset_type: "ETF", sector: "배당ETF", quantity: 180, avg_price: 27.8, currency: "USD", dividend_yield: 3.5, dividend_months: "3,6,9,12", memo: "미국 배당성장" },
      { id: 6, account_id: 2, ticker: "AGNC", name: "AGNC Investment", market: "US", asset_type: "STOCK", sector: "리츠/배당", quantity: 450, avg_price: 9.8, currency: "USD", dividend_yield: 14.5, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", memo: "월배당 리츠" },
      { id: 7, account_id: 3, ticker: "360750.KS", name: "TIGER 미국S&P500", market: "KR", asset_type: "ETF", sector: "미국지수", quantity: 1400, avg_price: 19200, currency: "KRW", dividend_yield: 1.2, dividend_months: "1,4,7,10", memo: "연금 코어" },
      { id: 8, account_id: 3, ticker: "133690.KS", name: "TIGER 미국나스닥100", market: "KR", asset_type: "ETF", sector: "미국지수", quantity: 220, avg_price: 118000, currency: "KRW", dividend_yield: 0.6, dividend_months: "1,4,7,10", memo: "나스닥 성장" },
      { id: 9, account_id: 3, ticker: "441680.KS", name: "TIGER 미국배당다우존스", market: "KR", asset_type: "ETF", sector: "배당ETF", quantity: 1600, avg_price: 11900, currency: "KRW", dividend_yield: 3.6, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", memo: "월배당" },
      { id: 10, account_id: 4, ticker: "472150.KS", name: "TIGER 배당커버드콜액티브", market: "KR", asset_type: "ETF", sector: "배당ETF", quantity: 1100, avg_price: 12800, currency: "KRW", dividend_yield: 9.8, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", memo: "ISA 비과세 배당" },
      { id: 11, account_id: 4, ticker: "069500.KS", name: "KODEX 200", market: "KR", asset_type: "ETF", sector: "국내지수", quantity: 300, avg_price: 34500, currency: "KRW", dividend_yield: 2.0, dividend_months: "1,4,7,10", memo: "국내 지수" },
      { id: 12, account_id: 5, ticker: "360750.KS", name: "TIGER 미국S&P500", market: "KR", asset_type: "ETF", sector: "미국지수", quantity: 650, avg_price: 19500, currency: "KRW", dividend_yield: 1.2, dividend_months: "1,4,7,10", memo: "IRP 위험자산" },
      { id: 13, account_id: 5, ticker: "488770.KS", name: "KODEX 머니마켓액티브", market: "KR", asset_type: "ETF", sector: "채권/MMF", quantity: 90, avg_price: 101200, currency: "KRW", dividend_yield: 3.1, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", memo: "IRP 안전자산" },
    ],
    other_assets: [
      { id: 1, category: "REAL_ESTATE", name: "사는 집", amount_krw: 70000000, subtitle: "자가 / 보증금 기준 (수정 가능)" },
      { id: 2, category: "CASH", name: "비상금 예금", amount_krw: 15000000, subtitle: "파킹통장·예금" },
      { id: 3, category: "LOAN", name: "신용/주담대 대출", amount_krw: 35000000, subtitle: "갚을 것" },
    ],
    strategy_portfolios: [
      { id: 1, name: "장기성장", kind: "GROWTH", description: "AI 밸류체인·미국지수 중심 · 공격·중립·안정 3가지", risk_profile: "대표 전략", benchmark_ticker: "^KS11" },
      { id: 2, name: "현금배당", kind: "DIVIDEND", description: "배당으로 매달 현금이 들어오는 월 현금흐름 자산", risk_profile: "월 현금흐름", benchmark_ticker: "^KS11" },
      { id: 3, name: "단기포트", kind: "SHORT_TERM", description: "주간·스윙 모멘텀 관심 종목 및 목표가 관리", risk_profile: "주간 스윙", benchmark_ticker: "^KS11" },
      { id: 4, name: "IRP/연저펀", kind: "PENSION", description: "연금 계좌용 · IRP 위험 70% · 안전 30% ETF 배분", risk_profile: "연금 70:30", benchmark_ticker: "^KS11" },
    ],
    strategy_targets: [
      { id: 1, portfolio_id: 1, group_name: "LLM", ticker: "ANT", name: "앤스로픽", market: "US", target_weight: 20, entry_price: 110.74, dividend_yield: 0, dividend_months: "3,6,9,12", thesis: "기업용 LLM 1위, 매출 급증" },
      { id: 2, portfolio_id: 1, group_name: "DC", ticker: "018260.KS", name: "삼성에스디에스", market: "KR", target_weight: 10, entry_price: 299000, dividend_yield: 1.5, dividend_months: "4", thesis: "한국 AI 데이터센터 + 보안·클라우드" },
      { id: 3, portfolio_id: 1, group_name: "DC HW", ticker: "000660.KS", name: "SK하이닉스", market: "KR", target_weight: 15, entry_price: 1265695, dividend_yield: 0.8, dividend_months: "4,5,8,11", thesis: "HBM 1위" },
      { id: 4, portfolio_id: 1, group_name: "DC HW", ticker: "005930.KS", name: "삼성전자", market: "KR", target_weight: 10, entry_price: 193743, dividend_yield: 2.1, dividend_months: "4,5,8,11", thesis: "메모리 가격↑, HBM4 공급" },
      { id: 5, portfolio_id: 1, group_name: "DC HW", ticker: "009150.KS", name: "삼성전기", market: "KR", target_weight: 5, entry_price: 939619, dividend_yield: 0.9, dividend_months: "4", thesis: "AI 서버 MLCC·기판" },
      { id: 21, portfolio_id: 1, group_name: "DC HW", ticker: "NVDA", name: "엔비디아", market: "US", target_weight: 5, entry_price: 156.73, dividend_yield: 0.03, dividend_months: "3,6,9,12", thesis: "AI GPU 1위" },
      { id: 22, portfolio_id: 1, group_name: "AI 인프라 SW", ticker: "NET", name: "클라우드플레어", market: "US", target_weight: 10, entry_price: 349.55, dividend_yield: 0, dividend_months: "3,6,9,12", thesis: "AI 트래픽을 받는 클라우드 네트워크·보안" },
      { id: 23, portfolio_id: 1, group_name: "피지컬AI", ticker: "108490.KQ", name: "로보티즈", market: "KR", target_weight: 5, entry_price: 289000, dividend_yield: 0, dividend_months: "4", thesis: "로봇 액추에이터 · 2027년 로봇 개화 기대" },
      { id: 24, portfolio_id: 1, group_name: "AI응용", ticker: "TEM", name: "템퍼스 AI", market: "US", target_weight: 5, entry_price: 64.75, dividend_yield: 0, dividend_months: "3,6,9,12", thesis: "AI 정밀의료 · 유전체 데이터" },
      { id: 25, portfolio_id: 1, group_name: "AI응용", ticker: "TXG", name: "10X 제노믹스", market: "US", target_weight: 5, entry_price: 71.94, dividend_yield: 0, dividend_months: "3,6,9,12", thesis: "단일세포·공간 유전체 장비 · AI 학습용 생물 데이터" },
      { id: 26, portfolio_id: 1, group_name: "현금", ticker: "488770.KS", name: "서비스 대기 현금 (KODEX 머니마켓액티브)", market: "KR", target_weight: 10, entry_price: 102930, dividend_yield: 3.1, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", thesis: "AI응용 서비스가 나오면 옮길 돈 · KODEX 머니마켓액티브" },
      { id: 6, portfolio_id: 2, group_name: "월배당 리츠", ticker: "AGNC", name: "AGNC Investment", market: "US", target_weight: 33.4, entry_price: 9.8, dividend_yield: 14.5, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", thesis: "미국 월배당 모기지 리츠" },
      { id: 7, portfolio_id: 2, group_name: "국내 월배당 ETF", ticker: "472150.KS", name: "TIGER 배당커버드콜액티브", market: "KR", target_weight: 33.3, entry_price: 12800, dividend_yield: 9.8, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", thesis: "ISA 절세 계좌 고배당 월배당" },
      { id: 8, portfolio_id: 2, group_name: "미국 배당 ETF", ticker: "441680.KS", name: "TIGER 미국배당다우존스", market: "KR", target_weight: 33.3, entry_price: 11900, dividend_yield: 3.6, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", thesis: "연금저축 안정적 배당성장" },
      { id: 9, portfolio_id: 4, group_name: "위험자산", ticker: "360750.KS", name: "TIGER 미국S&P500", market: "KR", target_weight: 30, entry_price: 19500, dividend_yield: 1.2, dividend_months: "1,4,7,10", thesis: "연금 핵심 미국 지수 ETF" },
      { id: 10, portfolio_id: 4, group_name: "위험자산", ticker: "133690.KS", name: "TIGER 미국나스닥100", market: "KR", target_weight: 20, entry_price: 115000, dividend_yield: 0.6, dividend_months: "1,4,7,10", thesis: "연금 성장 코어 ETF" },
      { id: 11, portfolio_id: 4, group_name: "위험자산", ticker: "441680.KS", name: "TIGER 미국배당다우존스", market: "KR", target_weight: 20, entry_price: 11900, dividend_yield: 3.6, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", thesis: "연금 배당성장 ETF" },
      { id: 12, portfolio_id: 4, group_name: "안전자산", ticker: "488770.KS", name: "KODEX 머니마켓액티브", market: "KR", target_weight: 30, entry_price: 101200, dividend_yield: 3.1, dividend_months: "1,2,3,4,5,6,7,8,9,10,11,12", thesis: "IRP 의무 안전자산 30% 파킹" },
    ],
    strategy_history: [],
    insight_notes: [
      {
        id: 1,
        category: "위클리",
        title: "내 포트폴리오 점검 원칙 (물렸을 때 대응 기준)",
        content:
          "1) 손실 종목을 감정적으로 추가매수하지 않고, 비중 상한선(종목당 20%)을 먼저 확인한다.\n2) 배당주/지수 ETF로 현금흐름을 만들며 버틸 체력을 확보한다.\n3) 미래에셋 연금·ISA 계좌는 매월 적립식 리밸런싱 유지.",
        source: "내 투자 원칙",
        source_url: "",
        tags: "원칙,리밸런싱,멘탈관리",
      },
      {
        id: 2,
        category: "메모",
        title: "미래에셋·메리츠 계좌 잔고 업데이트 & 백업 방법",
        content:
          "내 자산 > 자산 수정에서 종목을 추가하거나 '데이터 백업'으로 JSON 파일을 저장하면 PC와 스마트폰 간에도 데이터를 옮길 수 있습니다.",
        source: "사용 가이드",
        source_url: "",
        tags: "미래에셋,메리츠,백업",
      },
    ],
    macro: {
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
    },
  };
}

export function loadDb() {
  if (typeof window === "undefined") return createInitialDb();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const init = createInitialDb();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    const parsed = JSON.parse(raw);
    // 기존 사용자 로컬 DB에 신규 전략 포트(단기포트 / IRP·연저펀) 및 변경 이력 자동 보강
    let mutated = false;
    if (!Array.isArray(parsed.strategy_portfolios)) {
      parsed.strategy_portfolios = createInitialDb().strategy_portfolios;
      mutated = true;
    } else {
      const initDb = createInitialDb();
      if (!parsed.strategy_portfolios.some((p: any) => p.kind === "SHORT_TERM")) {
        const sp = initDb.strategy_portfolios.find((p: any) => p.kind === "SHORT_TERM");
        if (sp) {
          parsed.strategy_portfolios.push(sp);
          mutated = true;
        }
      }
      if (!parsed.strategy_portfolios.some((p: any) => p.kind === "PENSION")) {
        const pp = initDb.strategy_portfolios.find((p: any) => p.kind === "PENSION");
        if (pp) {
          const newId = Math.max(4, ...(parsed.strategy_portfolios.map((p: any) => Number(p.id) || 0))) + 1;
          parsed.strategy_portfolios.push({ ...pp, id: newId });
          if (!Array.isArray(parsed.strategy_targets)) parsed.strategy_targets = [];
          const defaultPensionTargets = initDb.strategy_targets.filter((t: any) => t.portfolio_id === 4);
          for (const dt of defaultPensionTargets) {
            parsed.nextId = (parsed.nextId || 100) + 1;
            parsed.strategy_targets.push({ ...dt, id: parsed.nextId, portfolio_id: newId });
          }
          mutated = true;
        }
      }
    }
    if (!Array.isArray(parsed.strategy_history)) {
      parsed.strategy_history = [];
      mutated = true;
    }
    if (!parsed.growth_v2_applied) {
      const initDb = createInitialDb();
      const growthPort = (parsed.strategy_portfolios || []).find((p: any) => p.kind === "GROWTH");
      if (growthPort) {
        const gId = growthPort.id;
        parsed.strategy_targets = (parsed.strategy_targets || []).filter(
          (t: any) => t.portfolio_id !== gId
        );
        const newGrowthTargets = initDb.strategy_targets.filter((t: any) => t.portfolio_id === 1);
        for (const gt of newGrowthTargets) {
          parsed.nextId = (parsed.nextId || 100) + 1;
          parsed.strategy_targets.push({ ...gt, id: parsed.nextId, portfolio_id: gId });
        }
        parsed.growth_v2_applied = true;
        mutated = true;
      }
    }
    if (mutated) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return createInitialDb();
  }
}

export function saveDbLocalOnly(db: any) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

export function saveDb(db: any) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  scheduleServerPush(db);
}

export function resetLocalDb() {
  if (typeof window === "undefined") return createInitialDb();
  const fresh = createInitialDb();
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  return fresh;
}

export function exportDbJson(): string {
  return JSON.stringify(loadDb(), null, 2);
}

export function importDbJson(jsonText: string) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.holdings)) {
    throw new Error("올바른 마이폴리오 백업 JSON 형식이 아닙니다.");
  }
  saveDb(parsed);
}

// 실시간 시세 메모리 캐시 (30초)
let quoteCache: Record<string, { ts: number; data: any }> = {};

export async function fetchQuotesBatch(tickers: string[], forceRefresh = false): Promise<Record<string, any>> {
  const unique = [...new Set(tickers.filter(Boolean))];
  const now = Date.now();
  const toFetch = forceRefresh
    ? unique
    : unique.filter((t) => !quoteCache[t] || now - quoteCache[t].ts > 30_000);

  if (toFetch.length > 0 && typeof window !== "undefined") {
    try {
      const res = await fetch(`/api/quote?tickers=${encodeURIComponent(toFetch.join(","))}`);
      if (res.ok) {
        const json = await res.json();
        const quotes = json.quotes || {};
        Object.entries(quotes).forEach(([tk, val]) => {
          quoteCache[tk] = { ts: now, data: val };
        });
      }
    } catch {
      // 실시간 API 불가 시 정적 분할 종가 캐시(/data/close/<ticker>.json) 폴백
    }

    // 실시간 API에서 못 받아온 종목은 사전 빌드 정적 종가 캐시에서 병렬 로드
    const missing = toFetch.filter((t) => !quoteCache[t]);
    if (missing.length > 0) {
      await Promise.all(
        missing.map(async (t) => {
          try {
            const safe = t.trim().toUpperCase().replace(/[^A-Za-z0-9._=-]/g, "_");
            const r = await fetch(`/data/close/${encodeURIComponent(safe)}.json`);
            if (r.ok) {
              const q = await r.json();
              if (q && q.price > 0) {
                quoteCache[t] = { ts: now, data: { ...q, live: false, source: "static-close" } };
              }
            }
          } catch {
            // 무시
          }
        })
      );
    }
  }

  const out: Record<string, any> = {};
  for (const t of unique) {
    if (quoteCache[t]) {
      out[t] = quoteCache[t].data;
    } else if (FALLBACK_QUOTES[t]) {
      out[t] = { ticker: t, ...FALLBACK_QUOTES[t], live: false };
    } else {
      out[t] = {
        ticker: t,
        price: 0,
        change_pct: 0,
        currency: t.endsWith(".KS") || t.endsWith(".KQ") ? "KRW" : "USD",
        live: false,
      };
    }
  }
  return out;
}
