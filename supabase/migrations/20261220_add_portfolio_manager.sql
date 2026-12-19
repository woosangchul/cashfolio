-- =========================================================
-- 신규 포트폴리오 관리 전용 독립 테이블 마이그레이션 (가족공유 지원)
-- - 가족공유 일관성: household_id + get_my_household_ids() RLS 적용
-- - 기존 주식·가계부 데이터(accounts, portfolio_holdings, transactions,
--   market_prices, monthly_snapshots, household_settings)와는 완전 독립
-- Supabase Dashboard > SQL Editor에 전체 복사 후 Run 하세요. (재실행 안전)
-- =========================================================

-- 1. 포트폴리오 워크스페이스 (가구별 독립 설정·전략·계획·벤치마크)
CREATE TABLE IF NOT EXISTS public.pm_portfolios (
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

-- 2. 독립 거래내역 (매수 · 매도 · 입금 · 출금 · 배당)
CREATE TABLE IF NOT EXISTS public.pm_transactions (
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

CREATE INDEX IF NOT EXISTS idx_pm_transactions_portfolio_date
  ON public.pm_transactions(portfolio_id, tx_date ASC, sort_order ASC);

-- 3. 정률투자 목표 비중 · 목표가
CREATE TABLE IF NOT EXISTS public.pm_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.pm_portfolios(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL DEFAULT '',
  target_weight NUMERIC(8, 3),
  target_price NUMERIC(18, 4),
  sort_order INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pm_targets_portfolio
  ON public.pm_targets(portfolio_id, sort_order ASC);

-- 4. 독립 시세보강 테이블 (기존 market_prices와 무관)
CREATE TABLE IF NOT EXISTS public.pm_quotes (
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

-- 5. 독립 월별 평가 기록 (기존 monthly_snapshots와 무관)
CREATE TABLE IF NOT EXISTS public.pm_monthly_records (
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

-- =========================================================
-- Row Level Security (가구 구성원 공동 접근 · 기존 주식 메뉴와 완전 분리)
-- =========================================================
ALTER TABLE public.pm_portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_monthly_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Manage own pm_portfolios" ON public.pm_portfolios;
DROP POLICY IF EXISTS "Manage household pm_portfolios" ON public.pm_portfolios;
CREATE POLICY "Manage household pm_portfolios" ON public.pm_portfolios
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));

DROP POLICY IF EXISTS "Manage own pm_transactions" ON public.pm_transactions;
DROP POLICY IF EXISTS "Manage household pm_transactions" ON public.pm_transactions;
CREATE POLICY "Manage household pm_transactions" ON public.pm_transactions
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));

DROP POLICY IF EXISTS "Manage own pm_targets" ON public.pm_targets;
DROP POLICY IF EXISTS "Manage household pm_targets" ON public.pm_targets;
CREATE POLICY "Manage household pm_targets" ON public.pm_targets
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));

DROP POLICY IF EXISTS "Manage own pm_quotes" ON public.pm_quotes;
DROP POLICY IF EXISTS "Manage household pm_quotes" ON public.pm_quotes;
CREATE POLICY "Manage household pm_quotes" ON public.pm_quotes
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));

DROP POLICY IF EXISTS "Manage own pm_monthly_records" ON public.pm_monthly_records;
DROP POLICY IF EXISTS "Manage household pm_monthly_records" ON public.pm_monthly_records;
CREATE POLICY "Manage household pm_monthly_records" ON public.pm_monthly_records
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));
