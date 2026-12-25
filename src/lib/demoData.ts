import type {
  Account,
  Category,
  Household,
  HouseholdMember,
  HouseholdSettings,
  MarketPrice,
  MonthlySnapshot,
  PortfolioHolding,
  SavingsGoal,
  Transaction,
} from '@/types/database';
import { getMonthKey, shiftMonth } from './format';

export const DEMO_COOKIE_NAME = 'asset_demo_mode';
export const DEMO_COOKIE_VALUE = '1';
export const DEMO_STORAGE_KEY = 'asset_demo_ledger_v1';

export const DEFAULT_HOUSEHOLD_SETTINGS: Omit<HouseholdSettings, 'household_id'> = {
  target_alloc: { usStock: 40, krStock: 25, cash: 25, brokerCash: 10 },
  goals: {
    netWorth: 150_000_000,
    emergency: 25_000_000,
    income: 3_000_000,
    invest: 100_000_000,
  },
  tax_limit: { contributed: 15_300_000, cap: 18_000_000 },
};

export function enableDemoCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${DEMO_COOKIE_NAME}=${DEMO_COOKIE_VALUE}; path=/; max-age=86400; SameSite=Lax`;
}

export function clearDemoCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${DEMO_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
}

export interface DemoLedgerState {
  households: Household[];
  activeHouseholdId: string;
  members: HouseholdMember[];
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  holdings: PortfolioHolding[];
  prices: Record<string, MarketPrice>;
  settings?: HouseholdSettings;
  snapshots?: MonthlySnapshot[];
  savingsGoals?: SavingsGoal[];
}

const DEMO_HOUSEHOLD_ID = 'demo-household-1';
const DEMO_USER_ID = 'demo-user';
const DEMO_SPOUSE_ID = 'demo-spouse';

function makeDate(monthKey: string, day: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const maxDay = new Date(y, m, 0).getDate();
  const safeDay = Math.min(Math.max(day, 1), maxDay);
  return `${monthKey}-${String(safeDay).padStart(2, '0')}`;
}

export function createInitialDemoState(): DemoLedgerState {
  const currentMonth = getMonthKey(new Date());
  const prevMonth1 = shiftMonth(currentMonth, -1);
  const pastMonths = Array.from({ length: 10 }, (_, idx) => shiftMonth(currentMonth, -(idx + 2)));

  const households: Household[] = [
    { id: DEMO_HOUSEHOLD_ID, name: '우리집 가계부 (체험)' },
  ];

  const members: HouseholdMember[] = [
    {
      household_id: DEMO_HOUSEHOLD_ID,
      user_id: DEMO_USER_ID,
      role: 'OWNER',
      profile: {
        id: DEMO_USER_ID,
        email: 'demo@asset-ledger.local',
        display_name: '체험 사용자',
        avatar_url: null,
      },
    },
    {
      household_id: DEMO_HOUSEHOLD_ID,
      user_id: DEMO_SPOUSE_ID,
      role: 'MEMBER',
      profile: {
        id: DEMO_SPOUSE_ID,
        email: 'family@asset-ledger.local',
        display_name: '가족 구성원',
        avatar_url: null,
      },
    },
  ];

  const accounts: Account[] = [
    {
      id: 'demo-acc-bank-1',
      household_id: DEMO_HOUSEHOLD_ID,
      owner_name: '공동',
      name: '생활비 통장',
      type: 'BANK',
      currency: 'KRW',
      balance: 4850000,
      is_active: true,
    },
    {
      id: 'demo-acc-bank-2',
      household_id: DEMO_HOUSEHOLD_ID,
      owner_name: '공동',
      name: '비상금 CMA',
      type: 'BANK',
      currency: 'KRW',
      balance: 12500000,
      is_active: true,
    },
    {
      id: 'demo-acc-savings-1',
      household_id: DEMO_HOUSEHOLD_ID,
      owner_name: '공동',
      name: '토스 여행적금',
      type: 'BANK',
      sub_type: 'SAVINGS',
      currency: 'KRW',
      balance: 2400000,
      is_active: true,
    },
    {
      id: 'demo-acc-card-1',
      household_id: DEMO_HOUSEHOLD_ID,
      owner_name: '체험 사용자',
      name: '주력 신용카드',
      type: 'CARD',
      currency: 'KRW',
      balance: -742000,
      is_active: true,
    },
    {
      id: 'demo-acc-broker-1',
      household_id: DEMO_HOUSEHOLD_ID,
      owner_name: '체험 사용자',
      name: '주식 증권계좌',
      type: 'BROKERAGE',
      currency: 'KRW',
      balance: 3200000,
      is_active: true,
    },
  ];

  const categories: Category[] = [
    {
      id: 'demo-cat-1',
      household_id: DEMO_HOUSEHOLD_ID,
      name: '주거/관리비',
      flow_type: 'EXPENSE',
      default_expense_type: 'FIXED',
      monthly_budget: 600000,
      sort_order: 1,
    },
    {
      id: 'demo-cat-2',
      household_id: DEMO_HOUSEHOLD_ID,
      name: '보험/세금',
      flow_type: 'EXPENSE',
      default_expense_type: 'FIXED',
      monthly_budget: 300000,
      sort_order: 2,
    },
    {
      id: 'demo-cat-3',
      household_id: DEMO_HOUSEHOLD_ID,
      name: '통신/구독',
      flow_type: 'EXPENSE',
      default_expense_type: 'FIXED',
      monthly_budget: 150000,
      sort_order: 3,
    },
    {
      id: 'demo-cat-4',
      household_id: DEMO_HOUSEHOLD_ID,
      name: '식비',
      flow_type: 'EXPENSE',
      default_expense_type: 'VARIABLE',
      monthly_budget: 800000,
      sort_order: 4,
    },
    {
      id: 'demo-cat-5',
      household_id: DEMO_HOUSEHOLD_ID,
      name: '교통/차량',
      flow_type: 'EXPENSE',
      default_expense_type: 'VARIABLE',
      monthly_budget: 250000,
      sort_order: 5,
    },
    {
      id: 'demo-cat-6',
      household_id: DEMO_HOUSEHOLD_ID,
      name: '생활/쇼핑',
      flow_type: 'EXPENSE',
      default_expense_type: 'VARIABLE',
      monthly_budget: 400000,
      sort_order: 6,
    },
    {
      id: 'demo-cat-7',
      household_id: DEMO_HOUSEHOLD_ID,
      name: '급여/사업소득',
      flow_type: 'INCOME',
      default_expense_type: null,
      monthly_budget: 0,
      sort_order: 7,
    },
    {
      id: 'demo-cat-8',
      household_id: DEMO_HOUSEHOLD_ID,
      name: '금융/배당소득',
      flow_type: 'INCOME',
      default_expense_type: null,
      monthly_budget: 0,
      sort_order: 8,
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'demo-tx-1',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-bank-1',
      to_account_id: null,
      category_id: 'demo-cat-7',
      trans_date: makeDate(currentMonth, 1),
      amount: 4600000,
      flow_type: 'INCOME',
      expense_type: null,
      is_recurring: false,
      memo: '월 급여',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    {
      id: 'demo-tx-2',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-bank-1',
      to_account_id: null,
      category_id: 'demo-cat-1',
      trans_date: makeDate(currentMonth, 3),
      amount: 550000,
      flow_type: 'EXPENSE',
      expense_type: 'FIXED',
      is_recurring: true,
      memo: '아파트 관리비 및 월세',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    {
      id: 'demo-tx-3',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-bank-1',
      to_account_id: null,
      category_id: 'demo-cat-2',
      trans_date: makeDate(currentMonth, 5),
      amount: 240000,
      flow_type: 'EXPENSE',
      expense_type: 'FIXED',
      is_recurring: true,
      memo: '실손·자동차 보험료',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    {
      id: 'demo-tx-4',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-card-1',
      to_account_id: null,
      category_id: 'demo-cat-3',
      trans_date: makeDate(currentMonth, 7),
      amount: 118000,
      flow_type: 'EXPENSE',
      expense_type: 'FIXED',
      is_recurring: true,
      memo: '휴대폰 + 인터넷 + OTT',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    {
      id: 'demo-tx-5',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-card-1',
      to_account_id: null,
      category_id: 'demo-cat-4',
      trans_date: makeDate(currentMonth, 9),
      amount: 285000,
      flow_type: 'EXPENSE',
      expense_type: 'VARIABLE',
      is_recurring: false,
      memo: '주말 마트 장보기 & 외식',
      created_by: DEMO_SPOUSE_ID,
      creator: { display_name: '가족 구성원' },
    },
    {
      id: 'demo-tx-6',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-card-1',
      to_account_id: null,
      category_id: 'demo-cat-5',
      trans_date: makeDate(currentMonth, 10),
      amount: 142000,
      flow_type: 'EXPENSE',
      expense_type: 'VARIABLE',
      is_recurring: false,
      memo: '주유 및 대중교통',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    {
      id: 'demo-tx-7',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-card-1',
      to_account_id: null,
      category_id: 'demo-cat-6',
      trans_date: makeDate(currentMonth, 11),
      amount: 197000,
      flow_type: 'EXPENSE',
      expense_type: 'VARIABLE',
      is_recurring: false,
      memo: '생활용품 구매',
      created_by: DEMO_SPOUSE_ID,
      creator: { display_name: '가족 구성원' },
    },
    {
      id: 'demo-tx-8',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-broker-1',
      to_account_id: null,
      category_id: 'demo-cat-8',
      trans_date: makeDate(currentMonth, 12),
      amount: 145000,
      flow_type: 'INCOME',
      expense_type: null,
      is_recurring: false,
      memo: '미국 주식 분기 배당금',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    // 지난 달 내역 (고정비 불러오기 및 6개월 추이 차트용)
    {
      id: 'demo-tx-p1-1',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-bank-1',
      to_account_id: null,
      category_id: 'demo-cat-1',
      trans_date: makeDate(prevMonth1, 3),
      amount: 550000,
      flow_type: 'EXPENSE',
      expense_type: 'FIXED',
      is_recurring: true,
      memo: '아파트 관리비 및 월세',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    {
      id: 'demo-tx-p1-2',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-bank-1',
      to_account_id: null,
      category_id: 'demo-cat-2',
      trans_date: makeDate(prevMonth1, 5),
      amount: 240000,
      flow_type: 'EXPENSE',
      expense_type: 'FIXED',
      is_recurring: true,
      memo: '실손·자동차 보험료',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    {
      id: 'demo-tx-p1-3',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-card-1',
      to_account_id: null,
      category_id: 'demo-cat-4',
      trans_date: makeDate(prevMonth1, 14),
      amount: 720000,
      flow_type: 'EXPENSE',
      expense_type: 'VARIABLE',
      is_recurring: false,
      memo: '지난달 식비 합계',
      created_by: DEMO_SPOUSE_ID,
      creator: { display_name: '가족 구성원' },
    },
    {
      id: 'demo-tx-p1-4',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-bank-1',
      to_account_id: 'demo-acc-card-1',
      category_id: null,
      trans_date: makeDate(prevMonth1, 25),
      amount: 950000,
      flow_type: 'TRANSFER',
      expense_type: null,
      is_recurring: false,
      memo: '신용카드 대금 결제',
      created_by: DEMO_USER_ID,
      creator: { display_name: '체험 사용자' },
    },
    ...pastMonths.flatMap((mk, idx) => [
      {
        id: `demo-tx-hist-f-${idx}`,
        household_id: DEMO_HOUSEHOLD_ID,
        account_id: 'demo-acc-bank-1',
        to_account_id: null,
        category_id: 'demo-cat-1',
        trans_date: makeDate(mk, 5),
        amount: 880000 + (idx % 3) * 20000,
        flow_type: 'EXPENSE' as const,
        expense_type: 'FIXED' as const,
        is_recurring: true,
        memo: '월 고정비 합계',
        created_by: DEMO_USER_ID,
        creator: { display_name: '체험 사용자' },
      },
      {
        id: `demo-tx-hist-v-${idx}`,
        household_id: DEMO_HOUSEHOLD_ID,
        account_id: 'demo-acc-card-1',
        to_account_id: null,
        category_id: 'demo-cat-4',
        trans_date: makeDate(mk, 16),
        amount: 720000 + ((idx * 110000) % 450000),
        flow_type: 'EXPENSE' as const,
        expense_type: 'VARIABLE' as const,
        is_recurring: false,
        memo: '변동 생활비',
        created_by: DEMO_SPOUSE_ID,
        creator: { display_name: '가족 구성원' },
      },
    ]),
  ];

  const holdings: PortfolioHolding[] = [
    {
      id: 'demo-hold-1',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-broker-1',
      ticker: '005930.KS',
      name: '삼성전자',
      market: 'KRX',
      quantity: 120,
      avg_price: 68500,
      currency: 'KRW',
    },
    {
      id: 'demo-hold-2',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-broker-1',
      ticker: '000660.KS',
      name: 'SK하이닉스',
      market: 'KRX',
      quantity: 25,
      avg_price: 172000,
      currency: 'KRW',
    },
    {
      id: 'demo-hold-3',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-broker-1',
      ticker: 'AAPL',
      name: '애플',
      market: 'US',
      quantity: 18,
      avg_price: 198,
      currency: 'USD',
    },
    {
      id: 'demo-hold-4',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-broker-1',
      ticker: 'NVDA',
      name: '엔비디아',
      market: 'US',
      quantity: 30,
      avg_price: 112,
      currency: 'USD',
    },
  ];

  const nowIso = new Date().toISOString();
  const prices: Record<string, MarketPrice> = {
    'USDKRW=X': { ticker: 'USDKRW=X', close_price: 1400, currency: 'KRW', updated_at: nowIso },
    '005930.KS': { ticker: '005930.KS', close_price: 74200, currency: 'KRW', updated_at: nowIso },
    '000660.KS': { ticker: '000660.KS', close_price: 196500, currency: 'KRW', updated_at: nowIso },
    AAPL: { ticker: 'AAPL', close_price: 229.5, currency: 'USD', updated_at: nowIso },
    NVDA: { ticker: 'NVDA', close_price: 138.2, currency: 'USD', updated_at: nowIso },
  };

  const savingsGoals: SavingsGoal[] = [
    {
      id: 'demo-goal-1',
      household_id: DEMO_HOUSEHOLD_ID,
      account_id: 'demo-acc-savings-1',
      name: '2027 도쿄 가족여행',
      emoji: '✈️',
      target_amount: 3000000,
      target_date: '2027-05-02',
      monthly_plan: 300000,
      status: 'SAVING',
      sort_order: 1,
    },
  ];

  return {
    households,
    activeHouseholdId: DEMO_HOUSEHOLD_ID,
    members,
    accounts,
    categories,
    transactions,
    holdings,
    prices,
    settings: {
      household_id: DEMO_HOUSEHOLD_ID,
      ...DEFAULT_HOUSEHOLD_SETTINGS,
    },
    snapshots: [],
    savingsGoals,
  };
}
