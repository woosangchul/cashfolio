export type AccountType = 'BANK' | 'CARD' | 'BROKERAGE' | 'CASH' | 'LOAN';
export type FlowType = 'INCOME' | 'EXPENSE' | 'TRANSFER';
export type ExpenseType = 'FIXED' | 'VARIABLE' | null;
export type MarketType = 'KRX' | 'US';
export type SavingsGoalStatus = 'SAVING' | 'SPENDING' | 'DONE';

export interface SavingsGoal {
  id: string;
  household_id: string;
  account_id: string;
  name: string;
  emoji: string;
  target_amount: number;
  target_date: string | null; // YYYY-MM-DD
  monthly_plan: number | null;
  status: SavingsGoalStatus;
  sort_order: number;
  created_at?: string;
}

export interface Profile {
  id: string;
  email: string | null;
  display_name: string;
  avatar_url: string | null;
}

export interface Household {
  id: string;
  name: string;
}

export interface HouseholdMember {
  household_id: string;
  user_id: string;
  role: 'OWNER' | 'MEMBER';
  profile?: Profile;
}

export interface Account {
  id: string;
  household_id: string;
  owner_name: string | null;
  name: string;
  type: AccountType;
  currency: string;
  balance: number;
  institution_name?: string;
  sub_type?: string | null;
  initial_balance?: number | null;
  interest_rate?: number | null;
  repay_method?: string | null;
  billing_day?: number | null;
  is_active: boolean;
}

export interface TargetAllocSettings {
  usStock: number;
  krStock: number;
  cash: number;
  brokerCash: number;
}

export interface GoalTargetsSettings {
  netWorth: number;
  emergency: number;
  income: number;
  invest: number;
}

export interface TaxLimitSettings {
  contributed: number;
  cap: number;
}

export interface HouseholdSettings {
  household_id: string;
  target_alloc: TargetAllocSettings;
  goals: GoalTargetsSettings;
  tax_limit: TaxLimitSettings;
}

export interface MonthlySnapshot {
  id: string;
  household_id: string;
  snapshot_month: string; // YYYY-MM-DD
  cash_and_bank_krw: number;
  card_debt_krw: number;
  stock_eval_krw: number;
  net_worth_krw: number;
}

export interface Category {
  id: string;
  household_id: string;
  name: string;
  flow_type: 'INCOME' | 'EXPENSE';
  default_expense_type: ExpenseType;
  monthly_budget: number;
  sort_order: number;
}

export interface Transaction {
  id: string;
  household_id: string;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  trans_date: string; // YYYY-MM-DD
  amount: number;
  flow_type: FlowType;
  expense_type: ExpenseType;
  is_recurring: boolean;
  memo: string;
  created_by: string | null;
  creator?: { display_name: string } | null;
}

export interface PortfolioHolding {
  id: string;
  household_id: string;
  account_id: string;
  ticker: string;
  name: string;
  market: MarketType;
  quantity: number;
  avg_price: number;
  currency: 'KRW' | 'USD';
}

export interface MarketPrice {
  ticker: string;
  close_price: number;
  currency: string;
  updated_at: string;
}
