-- =========================================================
-- 1. 테이블 정의
-- =========================================================

-- 사용자 공개 프로필 (공동 가계부 작성자 표시용)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT NOT NULL DEFAULT '사용자',
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 가구(공유 그룹)
CREATE TABLE public.households (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL DEFAULT '우리집 가계부',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 가구 구성원 매핑
CREATE TABLE public.household_members (
  household_id UUID REFERENCES public.households(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL DEFAULT 'OWNER' CHECK (role IN ('OWNER', 'MEMBER')),
  joined_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (household_id, user_id)
);

-- 초대 코드 (24시간 유효)
CREATE TABLE public.household_invites (
  code VARCHAR(12) PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours')
);

-- 계좌 및 결제수단 (입출금, 신용카드, 증권계좌, 현금, 대출)
CREATE TABLE public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  owner_name VARCHAR(50) DEFAULT '공동',
  name VARCHAR(100) NOT NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('BANK', 'CARD', 'BROKERAGE', 'CASH', 'LOAN')),
  currency VARCHAR(10) NOT NULL DEFAULT 'KRW',
  balance NUMERIC(18, 2) NOT NULL DEFAULT 0, -- 신용카드 미결제액 및 대출 잔액은 음수(-)로 누적
  institution_name VARCHAR(100) NOT NULL DEFAULT '',
  sub_type VARCHAR(30),
  initial_balance NUMERIC(18, 2),
  interest_rate NUMERIC(6, 3),
  repay_method VARCHAR(30),
  billing_day INT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 가구별 목표 · 리밸런싱 비중 · 절세 한도 설정
CREATE TABLE public.household_settings (
  household_id UUID PRIMARY KEY REFERENCES public.households(id) ON DELETE CASCADE,
  target_alloc JSONB NOT NULL DEFAULT '{"usStock": 40, "krStock": 25, "cash": 25, "brokerCash": 10}'::jsonb,
  goals JSONB NOT NULL DEFAULT '{"netWorth": 150000000, "emergency": 25000000, "income": 3000000, "invest": 100000000}'::jsonb,
  tax_limit JSONB NOT NULL DEFAULT '{"contributed": 15300000, "cap": 18000000}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 수입/지출 카테고리
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name VARCHAR(50) NOT NULL,
  flow_type VARCHAR(10) NOT NULL CHECK (flow_type IN ('INCOME', 'EXPENSE')),
  default_expense_type VARCHAR(10) CHECK (default_expense_type IN ('FIXED', 'VARIABLE')),
  monthly_budget NUMERIC(15, 2) DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0
);

-- 가계부 거래내역
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  to_account_id UUID REFERENCES public.accounts(id) ON DELETE RESTRICT,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  trans_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
  flow_type VARCHAR(10) NOT NULL CHECK (flow_type IN ('INCOME', 'EXPENSE', 'TRANSFER')),
  expense_type VARCHAR(10) CHECK (expense_type IN ('FIXED', 'VARIABLE')),
  is_recurring BOOLEAN NOT NULL DEFAULT false,
  memo TEXT DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_transactions_household_date
  ON public.transactions(household_id, trans_date DESC);

-- 주식 포트폴리오 보유 종목
CREATE TABLE public.portfolio_holdings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  ticker VARCHAR(30) NOT NULL,       -- 예: 005930.KS, AAPL
  name VARCHAR(100) NOT NULL,
  market VARCHAR(10) NOT NULL CHECK (market IN ('KRX', 'US')),
  quantity NUMERIC(18, 6) NOT NULL DEFAULT 0,
  avg_price NUMERIC(18, 4) NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL CHECK (currency IN ('KRW', 'USD')),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (account_id, ticker)
);

-- 종가 및 환율 캐시 (Python 배치 적재용)
CREATE TABLE public.market_prices (
  ticker VARCHAR(30) PRIMARY KEY,    -- 예: 005930.KS, AAPL, USDKRW=X
  close_price NUMERIC(18, 4) NOT NULL,
  currency VARCHAR(10) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 기본 환율 초기값 (배치 실행 전 폴백)
INSERT INTO public.market_prices (ticker, close_price, currency)
VALUES ('USDKRW=X', 1400.00, 'KRW')
ON CONFLICT (ticker) DO NOTHING;

-- 월말 순자산 스냅샷
CREATE TABLE public.monthly_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  snapshot_month DATE NOT NULL,
  cash_and_bank_krw NUMERIC(18, 2) NOT NULL DEFAULT 0,
  card_debt_krw NUMERIC(18, 2) NOT NULL DEFAULT 0,
  stock_eval_krw NUMERIC(18, 2) NOT NULL DEFAULT 0,
  net_worth_krw NUMERIC(18, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (household_id, snapshot_month)
);

-- =========================================================
-- 2. 트리거 및 RPC 함수
-- =========================================================

-- RLS 재귀 방지 헬퍼
CREATE OR REPLACE FUNCTION public.get_my_household_ids()
RETURNS SETOF UUID
LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT household_id FROM public.household_members WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.get_my_co_member_ids()
RETURNS SETOF UUID
LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT DISTINCT hm2.user_id
  FROM public.household_members hm1
  JOIN public.household_members hm2 ON hm1.household_id = hm2.household_id
  WHERE hm1.user_id = auth.uid();
$$;

-- 신규 가입 시 프로필·가계부·기본 카테고리·기본 계좌 자동 생성
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name TEXT;
  v_household_id UUID;
BEGIN
  v_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    split_part(NEW.email, '@', 1),
    '사용자'
  );

  INSERT INTO public.profiles (id, email, display_name, avatar_url)
  VALUES (NEW.id, NEW.email, v_name, NEW.raw_user_meta_data->>'avatar_url');

  INSERT INTO public.households (name)
  VALUES (v_name || '의 가계부')
  RETURNING id INTO v_household_id;

  INSERT INTO public.household_members (household_id, user_id, role)
  VALUES (v_household_id, NEW.id, 'OWNER');

  INSERT INTO public.household_settings (household_id)
  VALUES (v_household_id);

  INSERT INTO public.categories (household_id, name, flow_type, default_expense_type, monthly_budget, sort_order) VALUES
    (v_household_id, '주거/관리비', 'EXPENSE', 'FIXED', 500000, 1),
    (v_household_id, '보험/세금', 'EXPENSE', 'FIXED', 300000, 2),
    (v_household_id, '통신/구독', 'EXPENSE', 'FIXED', 150000, 3),
    (v_household_id, '식비', 'EXPENSE', 'VARIABLE', 800000, 4),
    (v_household_id, '교통/차량', 'EXPENSE', 'VARIABLE', 250000, 5),
    (v_household_id, '생활/쇼핑', 'EXPENSE', 'VARIABLE', 400000, 6),
    (v_household_id, '의료/건강', 'EXPENSE', 'VARIABLE', 150000, 7),
    (v_household_id, '경조사/기타', 'EXPENSE', 'VARIABLE', 200000, 8),
    (v_household_id, '급여/사업소득', 'INCOME', NULL, 0, 9),
    (v_household_id, '금융/배당소득', 'INCOME', NULL, 0, 10);

  INSERT INTO public.accounts (household_id, owner_name, name, type, currency, balance) VALUES
    (v_household_id, v_name, '생활비 통장', 'BANK', 'KRW', 0),
    (v_household_id, v_name, '주력 신용카드', 'CARD', 'KRW', 0),
    (v_household_id, v_name, '주식 증권계좌', 'BROKERAGE', 'KRW', 0);

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 거래 INSERT/UPDATE/DELETE 시 계좌 잔액 자동 동기화
CREATE OR REPLACE FUNCTION public.fn_sync_account_balance()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- 1. 기존 거래 원복 (DELETE / UPDATE)
  IF (TG_OP = 'DELETE' OR TG_OP = 'UPDATE') THEN
    IF OLD.flow_type = 'INCOME' THEN
      UPDATE public.accounts SET balance = balance - OLD.amount WHERE id = OLD.account_id;
    ELSIF OLD.flow_type = 'EXPENSE' THEN
      UPDATE public.accounts SET balance = balance + OLD.amount WHERE id = OLD.account_id;
    ELSIF OLD.flow_type = 'TRANSFER' AND OLD.to_account_id IS NOT NULL THEN
      UPDATE public.accounts SET balance = balance + OLD.amount WHERE id = OLD.account_id;
      UPDATE public.accounts SET balance = balance - OLD.amount WHERE id = OLD.to_account_id;
    END IF;
  END IF;

  -- 2. 신규 거래 반영 (INSERT / UPDATE)
  IF (TG_OP = 'INSERT' OR TG_OP = 'UPDATE') THEN
    IF NEW.flow_type = 'INCOME' THEN
      UPDATE public.accounts SET balance = balance + NEW.amount WHERE id = NEW.account_id;
    ELSIF NEW.flow_type = 'EXPENSE' THEN
      UPDATE public.accounts SET balance = balance - NEW.amount WHERE id = NEW.account_id;
    ELSIF NEW.flow_type = 'TRANSFER' AND NEW.to_account_id IS NOT NULL THEN
      UPDATE public.accounts SET balance = balance - NEW.amount WHERE id = NEW.account_id;
      UPDATE public.accounts SET balance = balance + NEW.amount WHERE id = NEW.to_account_id;
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_transactions_balance
AFTER INSERT OR UPDATE OR DELETE ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.fn_sync_account_balance();

-- 초대 코드 생성 RPC
CREATE OR REPLACE FUNCTION public.create_household_invite(p_household_id UUID)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_code TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.household_members
    WHERE household_id = p_household_id AND user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION '권한이 없습니다.';
  END IF;

  v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));

  INSERT INTO public.household_invites (code, household_id, created_by)
  VALUES (v_code, p_household_id, auth.uid());

  RETURN v_code;
END;
$$;

-- 초대 코드 수락 RPC
CREATE OR REPLACE FUNCTION public.accept_household_invite(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_household_id UUID;
BEGIN
  SELECT household_id INTO v_household_id
  FROM public.household_invites
  WHERE code = upper(trim(p_code)) AND expires_at > now();

  IF v_household_id IS NULL THEN
    RAISE EXCEPTION '유효하지 않거나 만료된 초대 코드입니다.';
  END IF;

  INSERT INTO public.household_members (household_id, user_id, role)
  VALUES (v_household_id, auth.uid(), 'MEMBER')
  ON CONFLICT DO NOTHING;

  RETURN v_household_id;
END;
$$;

-- =========================================================
-- 3. RLS (행 수준 보안) 정책
-- =========================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_holdings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "View own or co-member profiles" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR id IN (SELECT public.get_my_co_member_ids()));
CREATE POLICY "Update own profile" ON public.profiles
  FOR UPDATE USING (id = auth.uid());

CREATE POLICY "Access own households" ON public.households
  FOR ALL USING (id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "View household members" ON public.household_members
  FOR SELECT USING (household_id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "Manage own household invites" ON public.household_invites
  FOR SELECT USING (household_id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "Manage household accounts" ON public.accounts
  FOR ALL USING (household_id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "Manage household categories" ON public.categories
  FOR ALL USING (household_id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "Manage household transactions" ON public.transactions
  FOR ALL USING (household_id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "Manage household holdings" ON public.portfolio_holdings
  FOR ALL USING (household_id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "Manage household snapshots" ON public.monthly_snapshots
  FOR ALL USING (household_id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "Manage household settings" ON public.household_settings
  FOR ALL USING (household_id IN (SELECT public.get_my_household_ids()));

CREATE POLICY "Authenticated read market prices" ON public.market_prices
  FOR SELECT TO authenticated USING (true);

-- =========================================================
-- 4. 독립 포트폴리오 관리 전용 테이블 (가족공유 지원 · 기존 주식 메뉴와 완전 분리)
-- =========================================================
CREATE TABLE public.pm_portfolios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL DEFAULT '우리집 포트폴리오',
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  calendar_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  fire_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  bm2 VARCHAR(30) NOT NULL DEFAULT 'S&P 500',
  bm3 VARCHAR(30) NOT NULL DEFAULT 'NASDAQ',
  benchmarks JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (household_id)
);

CREATE TABLE public.pm_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.pm_portfolios(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  tx_date DATE NOT NULL,
  tx_type VARCHAR(20) NOT NULL CHECK (tx_type IN ('입금', '출금', '매수', '매도', '배당')),
  name VARCHAR(120) NOT NULL DEFAULT '',
  ticker VARCHAR(40) NOT NULL DEFAULT '',
  qty NUMERIC(18, 6) NOT NULL DEFAULT 0,
  price NUMERIC(18, 4) NOT NULL DEFAULT 0,
  thesis VARCHAR(80) NOT NULL DEFAULT '',
  memo TEXT NOT NULL DEFAULT '',
  actual_krw NUMERIC(18, 2),
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_pm_transactions_portfolio_date
  ON public.pm_transactions(portfolio_id, tx_date ASC, sort_order ASC);

CREATE TABLE public.pm_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.pm_portfolios(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL DEFAULT '',
  target_weight NUMERIC(8, 3),
  target_price NUMERIC(18, 4),
  sort_order INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_pm_targets_portfolio
  ON public.pm_targets(portfolio_id, sort_order ASC);

CREATE TABLE public.pm_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.pm_portfolios(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  ticker VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL DEFAULT '',
  price NUMERIC(18, 4) NOT NULL DEFAULT 0,
  market_cap_eok NUMERIC(18, 2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (portfolio_id, ticker)
);

CREATE TABLE public.pm_monthly_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.pm_portfolios(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  record_month DATE NOT NULL,
  total_asset NUMERIC(18, 2),
  stock_eval NUMERIC(18, 2),
  kospi NUMERIC(12, 4),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (portfolio_id, record_month)
);

ALTER TABLE public.pm_portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_monthly_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Manage household pm_portfolios" ON public.pm_portfolios
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));
CREATE POLICY "Manage household pm_transactions" ON public.pm_transactions
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));
CREATE POLICY "Manage household pm_targets" ON public.pm_targets
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));
CREATE POLICY "Manage household pm_quotes" ON public.pm_quotes
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));
CREATE POLICY "Manage household pm_monthly_records" ON public.pm_monthly_records
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));

-- 디스코드 연동 테이블/컬럼은 supabase/migrations/20261231_add_discord_integration.sql 을 실행하세요.
