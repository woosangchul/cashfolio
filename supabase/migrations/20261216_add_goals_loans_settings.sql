-- =========================================================
-- 기존 Supabase DB용 추가 마이그레이션 (데이터 유지 · 재실행 안전)
-- Supabase Dashboard > SQL Editor에 전체 복사 후 Run 하세요.
-- =========================================================

-- 1. accounts 테이블 확장 (LOAN 타입 및 대출/금융사 메타 컬럼)
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.accounts'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%type%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.accounts DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_type_check
  CHECK (type IN ('BANK', 'CARD', 'BROKERAGE', 'CASH', 'LOAN'));

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS institution_name VARCHAR(100) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sub_type VARCHAR(30),
  ADD COLUMN IF NOT EXISTS initial_balance NUMERIC(18, 2),
  ADD COLUMN IF NOT EXISTS interest_rate NUMERIC(6, 3),
  ADD COLUMN IF NOT EXISTS repay_method VARCHAR(30),
  ADD COLUMN IF NOT EXISTS billing_day INT;

-- 2. 가구별 목표 · 리밸런싱 목표비중 · 절세한도 설정 테이블
CREATE TABLE IF NOT EXISTS public.household_settings (
  household_id UUID PRIMARY KEY REFERENCES public.households(id) ON DELETE CASCADE,
  target_alloc JSONB NOT NULL DEFAULT '{"usStock": 40, "krStock": 25, "cash": 25, "brokerCash": 10}'::jsonb,
  goals JSONB NOT NULL DEFAULT '{"netWorth": 150000000, "emergency": 25000000, "income": 3000000, "invest": 100000000}'::jsonb,
  tax_limit JSONB NOT NULL DEFAULT '{"contributed": 15300000, "cap": 18000000}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.household_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Manage household settings" ON public.household_settings;
CREATE POLICY "Manage household settings" ON public.household_settings
  FOR ALL USING (household_id IN (SELECT public.get_my_household_ids()));

-- 기존 가구들에 기본 설정 행 자동 생성
INSERT INTO public.household_settings (household_id)
SELECT id FROM public.households
ON CONFLICT (household_id) DO NOTHING;

-- 3. 신규 가입 트리거(handle_new_user)에 household_settings 기본 생성 반영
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
  VALUES (v_household_id)
  ON CONFLICT (household_id) DO NOTHING;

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
