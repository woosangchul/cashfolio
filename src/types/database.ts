export type AccountType = 'BANK' | 'CARD' | 'BROKERAGE' | 'CASH';
export type FlowType = 'INCOME' | 'EXPENSE' | 'TRANSFER';
export type ExpenseType = 'FIXED' | 'VARIABLE' | null;
export type MarketType = 'KRX' | 'US';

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
  is_active: boolean;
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
