export type StrategyType = '정액매수' | '점증평가' | '동일비중' | '가치가중' | '정률';
export type TxType = '입금' | '출금' | '매수' | '매도' | '배당';
export type BenchmarkKey = 'KOSPI' | 'KOSDAQ' | 'S&P 500' | 'NASDAQ' | 'MSCI World' | '없음';
export type RatioBasis = '총자산 (현금 포함)' | '주식 평가액만';
export type LabTabId =
  | 'dashboard'
  | 'transactions'
  | 'holdings'
  | 'strategy'
  | 'performance'
  | 'risk'
  | 'rebalancing'
  | 'benchmark'
  | 'calendar'
  | 'goals'
  | 'fixedRatio'
  | 'monthly'
  | 'settings'
  | 'quotes'
  | 'guide';

export const THESIS_LIST = [
  '사모신용',
  '에너지 지정학',
  'AI 반도체',
  'K-방산',
  'BOJ',
  'AI 전력·우라늄·SMR',
  '미국 부채',
  'K-뷰티',
  'AI 전력 인프라·ESS',
] as const;

export const THESIS_ALL = [...THESIS_LIST, '기타'] as const;

export const STRATEGIES: {
  id: StrategyType;
  label: string;
  shortDesc: string;
  detail: string;
}[] = [
  {
    id: '정액매수',
    label: '정액매수 (DCA)',
    shortDesc: '매월 같은 금액 매수 · 평균 단가 평준화',
    detail: '매월 동일 금액으로 매수해 매수 단가를 평균화합니다. 초보자 권장 · 시장 예측 불필요.',
  },
  {
    id: '점증평가',
    label: '점증평가 (VA)',
    shortDesc: '목표 자산곡선 추종 · 하락 시 더 매수',
    detail: '포트폴리오 가치가 목표 곡선을 따르도록 매수액을 동적 조정합니다. 적립캘린더 VA 열에서 이번 달 매수액을 확인합니다.',
  },
  {
    id: '동일비중',
    label: '동일비중 (EW)',
    shortDesc: '모든 종목 1/N 균등 분배',
    detail: '보유 종목 전체에 1/N 균등 배분해 분산 효과를 극대화합니다. 종목이 늘어나면 목표 비중이 자동 재분배됩니다.',
  },
  {
    id: '가치가중',
    label: '가치가중 (기대수익률)',
    shortDesc: '목표 주가 대비 기대수익률 가중',
    detail: '본인 판단 목표 주가 기준 기대수익률((목표가-현재가)/현재가)이 양수인 종목에만 비례 가중치를 부여합니다.',
  },
  {
    id: '정률',
    label: '정률 (정률 투자법)',
    shortDesc: '목표 비중 ±임계값 벗어나면 리밸런싱',
    detail: '정률투자 탭에서 입력한 목표 비중을 기준으로 임계값(%p) 이상 벗어나면 알림을 표시하고 기계적으로 리밸런싱합니다.',
  },
];

export const BENCHMARK_OPTIONS: BenchmarkKey[] = [
  'KOSPI',
  'KOSDAQ',
  'S&P 500',
  'NASDAQ',
  'MSCI World',
  '없음',
];

export interface LabTx {
  id: string;
  date: string; // YYYY-MM-DD
  type: TxType;
  name: string;
  ticker: string;
  qty: number;
  price: number; // 종목 통화 기준 (입금/출금은 원화 금액을 qty에, price는 1 또는 빈값)
  thesis: string;
  memo: string;
  actualKrw?: number | null; // L열: 미국 매수/매도 실제 원화총액 또는 배당 세후 원화금액
}

export interface TargetConfigRow {
  id: string;
  name: string; // 종목명 또는 '현금'
  targetWeight: number | null; // 0~100 (%)
  targetPrice: number | null; // 종목 통화
}

export interface QuoteRow {
  ticker: string;
  name: string;
  price: number; // 종목 통화
  marketCapEok: number | null; // 참조용 시가총액(억)
}

export interface BenchmarkQuote {
  key: Exclude<BenchmarkKey, '없음'>;
  symbol: string;
  current: number;
  start: number;
  monthlyHistory?: Record<string, number>; // YYYY-MM -> close
}

export interface MonthlyRecord {
  month: string; // YYYY-MM-DD (month-end)
  totalAsset: number | null; // B열
  stockEval: number | null; // J열
  kospi: number | null; // F열
}

export interface GoalItem {
  id: string;
  name: string;
  targetAmount: number;
  years: number;
}

export interface CalendarPlan {
  startMonthly: number;
  annualIncreasePct: number;
  quarterlyBonus: number;
  vaTargetReturnPct: number;
}

export interface FirePlan {
  annualExpense: number;
  expectedReturnPct: number;
  goals: GoalItem[];
}

export interface LabSettings {
  userName: string;
  manualStartDate: string;
  baseCurrency: 'KRW' | 'USD' | 'EUR' | 'JPY';
  strategy: StrategyType;
  benchmark: BenchmarkKey;
  dcaCycleMonths: 1 | 3 | 6 | 12;
  dcaAmount: number;
  krFeePct: number; // 0.015
  krTaxPct: number; // 0.2
  krDivTaxPct: number; // 15.4
  usFeePct: number; // 0.25
  usDivTaxPct: number; // 15
  riskFreePct: number; // 3.5
  rebalanceCycleMonths: number; // 1
  fixedRatioThresholdPp: number; // 5
  fixedRatioEnabled: boolean;
  fixedRatioBasis: RatioBasis;
  lastRebalanceDate: string;
  autoFx: number; // 1345.54
  manualFx: string; // override
  lastAutoUpdate: string;
  version: string;
  latestVersion: string;
}

export interface LabState {
  txs: LabTx[];
  targets: TargetConfigRow[];
  quotes: Record<string, QuoteRow>;
  benchmarks: BenchmarkQuote[];
  bm2: BenchmarkKey;
  bm3: BenchmarkKey;
  monthly: MonthlyRecord[];
  calendar: CalendarPlan;
  fire: FirePlan;
  settings: LabSettings;
}

/** 엑셀 월별평가 시트 실제 KOSPI 월말 종가 (2023-05 ~ 2026-11) */
export const EXCEL_KOSPI_HISTORY: Record<string, number> = {
  '2023-05': 2577.12,
  '2023-06': 2564.28,
  '2023-07': 2632.58,
  '2023-08': 2556.27,
  '2023-09': 2465.07,
  '2023-10': 2277.99,
  '2023-11': 2535.29,
  '2023-12': 2655.28,
  '2024-01': 2497.09,
  '2024-02': 2642.36,
  '2024-03': 2746.63,
  '2024-04': 2692.06,
  '2024-05': 2636.52,
  '2024-06': 2797.82,
  '2024-07': 2770.69,
  '2024-08': 2674.31,
  '2024-09': 2593.27,
  '2024-10': 2556.15,
  '2024-11': 2455.91,
  '2024-12': 2399.49,
  '2025-01': 2517.37,
  '2025-02': 2532.78,
  '2025-03': 2481.12,
  '2025-04': 2556.61,
  '2025-05': 2697.67,
  '2025-06': 3071.7,
  '2025-07': 3245.44,
  '2025-08': 3186.01,
  '2025-09': 3424.6,
  '2025-10': 4107.5,
  '2025-11': 3926.59,
  '2025-12': 4214.17,
  '2026-01': 5224.36,
  '2026-02': 6244.13,
  '2026-03': 5052.46,
  '2026-04': 6598.87,
  '2026-05': 8476.15,
  '2026-06': 8476.48,
  '2026-07': 6595.45,
  '2026-08': 6820.02,
  '2026-09': 6838.04,
  '2026-10': 5730.74,
  '2026-11': 5221.17,
};

function buildMonthEndDates(startYear: number, startMonth: number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(startYear, startMonth - 1 + i + 1, 0);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    out.push(`${y}-${m}-${day}`);
  }
  return out;
}

export function createBaseBenchmarks(): BenchmarkQuote[] {
  return [
    { key: 'KOSPI', symbol: 'KRX:KOSPI', current: 5150.48, start: 5221.17, monthlyHistory: { ...EXCEL_KOSPI_HISTORY } },
    {
      key: 'KOSDAQ',
      symbol: 'KRX:KOSDAQ',
      current: 746.92,
      start: 738.1,
      monthlyHistory: {
        '2025-12': 712.3,
        '2026-01': 728.4,
        '2026-02': 765.8,
        '2026-03': 701.2,
        '2026-04': 742.6,
        '2026-05': 811.4,
        '2026-06': 824.5,
        '2026-07': 755.1,
        '2026-08': 769.8,
        '2026-09': 774.2,
        '2026-10': 748.9,
        '2026-11': 738.1,
      },
    },
    {
      key: 'S&P 500',
      symbol: 'INDEXSP:.INX',
      current: 7301.33,
      start: 7196.6,
      monthlyHistory: {
        '2025-12': 6120.4,
        '2026-01': 6285.1,
        '2026-02': 6340.8,
        '2026-03': 6212.5,
        '2026-04': 6490.2,
        '2026-05': 6725.6,
        '2026-06': 6844.9,
        '2026-07': 6798.3,
        '2026-08': 6954.1,
        '2026-09': 7041.2,
        '2026-10': 7122.8,
        '2026-11': 7344.73,
      },
    },
    {
      key: 'NASDAQ',
      symbol: 'INDEXNASDAQ:.IXIC',
      current: 24888.18,
      start: 24888.18,
      monthlyHistory: {
        '2025-12': 20154.3,
        '2026-01': 20892.4,
        '2026-02': 21108.9,
        '2026-03': 20420.1,
        '2026-04': 21688.5,
        '2026-05': 22741.2,
        '2026-06': 23194.6,
        '2026-07': 22810.4,
        '2026-08': 23455.8,
        '2026-09': 23892.1,
        '2026-10': 24115.6,
        '2026-11': 24479.21,
      },
    },
    {
      key: 'MSCI World',
      symbol: 'URTH',
      current: 195.71,
      start: 195.71,
      monthlyHistory: {
        '2025-12': 168.4,
        '2026-01': 171.2,
        '2026-02': 173.8,
        '2026-03': 170.5,
        '2026-04': 177.9,
        '2026-05': 183.4,
        '2026-06': 186.1,
        '2026-07': 184.7,
        '2026-08': 188.9,
        '2026-09': 190.4,
        '2026-10': 192.6,
        '2026-11': 195.71,
      },
    },
  ];
}

export function createDefaultSettings(userName = '상철 (테스트)'): LabSettings {
  return {
    userName,
    manualStartDate: '',
    baseCurrency: 'KRW',
    strategy: '정률',
    benchmark: 'KOSPI',
    dcaCycleMonths: 1,
    dcaAmount: 1_000_000,
    krFeePct: 0.015,
    krTaxPct: 0.2,
    krDivTaxPct: 15.4,
    usFeePct: 0.25,
    usDivTaxPct: 15,
    riskFreePct: 3.5,
    rebalanceCycleMonths: 1,
    fixedRatioThresholdPp: 5,
    fixedRatioEnabled: true,
    fixedRatioBasis: '총자산 (현금 포함)',
    lastRebalanceDate: '2026-11-15',
    autoFx: 1345.54,
    manualFx: '',
    lastAutoUpdate: '2026-12-18 17:26',
    version: '2.4',
    latestVersion: '2.4',
  };
}

export function createSampleState(initialFx?: number): LabState {
  const settings = createDefaultSettings('상철 (테스트)');
  if (initialFx && initialFx > 500) {
    settings.autoFx = Number(initialFx.toFixed(2));
  }

  const monthDates = buildMonthEndDates(2023, 5, 96); // 2023-05 ~ 2031-04
  const sampleSnapshots: Record<string, { total: number; stock: number }> = {
    '2026-01': { total: 4_020_000, stock: 3_150_000 },
    '2026-02': { total: 5_290_000, stock: 4_480_000 },
    '2026-03': { total: 6_110_000, stock: 5_180_000 },
    '2026-04': { total: 7_420_000, stock: 6_340_000 },
    '2026-05': { total: 8_980_000, stock: 7_820_000 },
    '2026-06': { total: 10_340_000, stock: 8_910_000 },
    '2026-07': { total: 10_960_000, stock: 9_210_000 },
    '2026-08': { total: 12_180_000, stock: 10_420_000 },
    '2026-09': { total: 13_450_000, stock: 11_640_000 },
    '2026-10': { total: 14_120_000, stock: 12_080_000 },
    '2026-11': { total: 15_460_000, stock: 13_290_000 },
  };

  return {
    settings,
    bm2: 'S&P 500',
    bm3: 'NASDAQ',
    calendar: {
      startMonthly: 1_000_000,
      annualIncreasePct: 5,
      quarterlyBonus: 1_000_000,
      vaTargetReturnPct: 7,
    },
    fire: {
      annualExpense: 36_000_000,
      expectedReturnPct: 7,
      goals: [
        { id: 'g1', name: '결혼 자금', targetAmount: 50_000_000, years: 3 },
        { id: 'g2', name: '전세 (서울)', targetAmount: 300_000_000, years: 5 },
        { id: 'g3', name: '주택 매매 (서울 외)', targetAmount: 500_000_000, years: 10 },
        { id: 'g4', name: '자녀 교육 자금', targetAmount: 100_000_000, years: 15 },
        { id: 'g5', name: '노후 자금 (별도)', targetAmount: 500_000_000, years: 25 },
      ],
    },
    txs: [
      { id: 't1', date: '2026-01-05', type: '입금', name: '현금 입금', ticker: '', qty: 4_000_000, price: 1, thesis: '', memo: '초기 시드 입금' },
      { id: 't2', date: '2026-01-08', type: '매수', name: 'SK하이닉스', ticker: '000660.KS', qty: 12, price: 185_000, thesis: 'AI 반도체', memo: '기초 매수' },
      { id: 't3', date: '2026-01-12', type: '매수', name: '한화에어로스페이스', ticker: '012450.KS', qty: 3, price: 320_000, thesis: 'K-방산', memo: '방산 수주 모멘텀' },
      { id: 't4', date: '2026-02-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_200_000, price: 1, thesis: '', memo: '2월 정기 적립' },
      { id: 't5', date: '2026-02-10', type: '매수', name: 'NVDA', ticker: 'NVDA', qty: 6, price: 132, thesis: 'AI 반도체', memo: '미국 반도체 분할', actualKrw: 1_078_000 },
      { id: 't6', date: '2026-03-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_000_000, price: 1, thesis: '', memo: '3월 정기 적립' },
      { id: 't7', date: '2026-03-11', type: '매수', name: 'HD현대일렉트릭', ticker: '267260.KS', qty: 3, price: 342_000, thesis: 'AI 전력 인프라·ESS', memo: '변압기 사이클' },
      { id: 't8', date: '2026-04-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_500_000, price: 1, thesis: '', memo: '4월 적립' },
      { id: 't9', date: '2026-04-14', type: '매수', name: '에이피알', ticker: '278470.KS', qty: 18, price: 62_000, thesis: 'K-뷰티', memo: '글로벌 뷰티 성장' },
      { id: 't10', date: '2026-05-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_500_000, price: 1, thesis: '', memo: '5월 적립' },
      { id: 't11', date: '2026-05-12', type: '매수', name: 'CCJ', ticker: 'CCJ', qty: 14, price: 54.5, thesis: 'AI 전력·우라늄·SMR', memo: '우라늄 장기 보유', actualKrw: 1_042_000 },
      { id: 't12', date: '2026-06-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_200_000, price: 1, thesis: '', memo: '6월 적립' },
      { id: 't13', date: '2026-06-15', type: '매도', name: 'SK하이닉스', ticker: '000660.KS', qty: 3, price: 224_000, thesis: 'AI 반도체', memo: '비중 조절 일부 익절' },
      { id: 't14', date: '2026-06-22', type: '배당', name: 'NVDA', ticker: 'NVDA', qty: 1, price: 18_500, thesis: 'AI 반도체', memo: '분기 배당 세후', actualKrw: 18_500 },
      { id: 't15', date: '2026-07-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_000_000, price: 1, thesis: '', memo: '7월 적립' },
      { id: 't16', date: '2026-08-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_200_000, price: 1, thesis: '', memo: '8월 적립' },
      { id: 't17', date: '2026-08-12', type: '매수', name: 'SCHD', ticker: 'SCHD', qty: 32, price: 28.4, thesis: '미국 부채', memo: '배당 방어 ETF', actualKrw: 1_228_000 },
      { id: 't18', date: '2026-09-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_200_000, price: 1, thesis: '', memo: '9월 적립' },
      { id: 't19', date: '2026-09-14', type: '매수', name: 'SK하이닉스', ticker: '000660.KS', qty: 5, price: 205_000, thesis: 'AI 반도체', memo: '눌림목 추가 매수' },
      { id: 't20', date: '2026-10-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_000_000, price: 1, thesis: '', memo: '10월 적립' },
      { id: 't21', date: '2026-10-16', type: '매수', name: 'CVX', ticker: 'CVX', qty: 5, price: 148, thesis: '에너지 지정학', memo: '에너지 헤지', actualKrw: 995_000 },
      { id: 't22', date: '2026-11-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_200_000, price: 1, thesis: '', memo: '11월 적립' },
      { id: 't23', date: '2026-11-18', type: '매수', name: 'SCHD', ticker: 'SCHD', qty: 24, price: 29.1, thesis: '미국 부채', memo: '정기 적립', actualKrw: 940_000 },
      { id: 't24', date: '2026-12-05', type: '입금', name: '현금 입금', ticker: '', qty: 1_000_000, price: 1, thesis: '', memo: '12월 적립' },
      { id: 't25', date: '2026-12-10', type: '배당', name: 'SCHD', ticker: 'SCHD', qty: 1, price: 42_600, thesis: '미국 부채', memo: '분기 배당 세후', actualKrw: 42_600 },
    ],
    quotes: {
      '000660.KS': { ticker: '000660.KS', name: 'SK하이닉스', price: 218_000, marketCapEok: 1_587_000 },
      '012450.KS': { ticker: '012450.KS', name: '한화에어로스페이스', price: 412_000, marketCapEok: 187_800 },
      '267260.KS': { ticker: '267260.KS', name: 'HD현대일렉트릭', price: 388_000, marketCapEok: 139_800 },
      '278470.KS': { ticker: '278470.KS', name: '에이피알', price: 78_500, marketCapEok: 29_900 },
      NVDA: { ticker: 'NVDA', name: 'NVDA', price: 158.4, marketCapEok: 51_200_000 },
      CCJ: { ticker: 'CCJ', name: 'CCJ', price: 62.8, marketCapEok: 368_000 },
      SCHD: { ticker: 'SCHD', name: 'SCHD', price: 30.2, marketCapEok: null },
      CVX: { ticker: 'CVX', name: 'CVX', price: 156.2, marketCapEok: 3_760_000 },
    },
    targets: [
      { id: 'tg1', name: 'SK하이닉스', targetWeight: 20, targetPrice: 280_000 },
      { id: 'tg2', name: '한화에어로스페이스', targetWeight: 10, targetPrice: 490_000 },
      { id: 'tg3', name: 'HD현대일렉트릭', targetWeight: 10, targetPrice: 460_000 },
      { id: 'tg4', name: '에이피알', targetWeight: 10, targetPrice: 98_000 },
      { id: 'tg5', name: 'NVDA', targetWeight: 12, targetPrice: 195 },
      { id: 'tg6', name: 'CCJ', targetWeight: 8, targetPrice: 78 },
      { id: 'tg7', name: 'SCHD', targetWeight: 12, targetPrice: 34 },
      { id: 'tg8', name: 'CVX', targetWeight: 6, targetPrice: 175 },
      { id: 'tg9', name: '현금', targetWeight: 12, targetPrice: null },
    ],
    benchmarks: createBaseBenchmarks(),
    monthly: monthDates.map((d) => {
      const ym = d.slice(0, 7);
      const snap = sampleSnapshots[ym];
      return {
        month: d,
        totalAsset: snap?.total ?? null,
        stockEval: snap?.stock ?? null,
        kospi: EXCEL_KOSPI_HISTORY[ym] ?? null,
      };
    }),
  };
}

export function createEmptyState(initialFx?: number): LabState {
  const settings = createDefaultSettings('');
  settings.strategy = '정액매수';
  if (initialFx && initialFx > 500) {
    settings.autoFx = Number(initialFx.toFixed(2));
  }
  const monthDates = buildMonthEndDates(2023, 5, 96);
  return {
    settings,
    bm2: 'S&P 500',
    bm3: 'NASDAQ',
    calendar: {
      startMonthly: 1_000_000,
      annualIncreasePct: 5,
      quarterlyBonus: 1_000_000,
      vaTargetReturnPct: 7,
    },
    fire: {
      annualExpense: 36_000_000,
      expectedReturnPct: 7,
      goals: [
        { id: 'g1', name: '결혼 자금', targetAmount: 50_000_000, years: 3 },
        { id: 'g2', name: '전세 (서울)', targetAmount: 300_000_000, years: 5 },
        { id: 'g3', name: '주택 매매 (서울 외)', targetAmount: 500_000_000, years: 10 },
        { id: 'g4', name: '자녀 교육 자금', targetAmount: 100_000_000, years: 15 },
        { id: 'g5', name: '노후 자금 (별도)', targetAmount: 500_000_000, years: 25 },
      ],
    },
    txs: [],
    quotes: {},
    targets: [],
    benchmarks: createBaseBenchmarks(),
    monthly: monthDates.map((d) => ({
      month: d,
      totalAsset: null,
      stockEval: null,
      kospi: EXCEL_KOSPI_HISTORY[d.slice(0, 7)] ?? null,
    })),
  };
}
