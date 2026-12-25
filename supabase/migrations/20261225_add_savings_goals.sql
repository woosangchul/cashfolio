-- =========================================================
-- 목적별 저축(여행 · 구매 등) 전용 계좌 연결 마이그레이션 (재실행 안전)
-- Supabase Dashboard > SQL Editor에 전체 복사 후 Run 하세요.
-- =========================================================

CREATE TABLE IF NOT EXISTS public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  emoji VARCHAR(12) NOT NULL DEFAULT '✈️',
  target_amount NUMERIC(18, 2) NOT NULL CHECK (target_amount > 0),
  target_date DATE,
  monthly_plan NUMERIC(18, 2),
  status VARCHAR(16) NOT NULL DEFAULT 'SAVING'
    CHECK (status IN ('SAVING', 'SPENDING', 'DONE')),
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_savings_goals_household
  ON public.savings_goals(household_id, sort_order ASC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_savings_goals_account
  ON public.savings_goals(account_id);

ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Manage household savings_goals" ON public.savings_goals;
CREATE POLICY "Manage household savings_goals" ON public.savings_goals
  FOR ALL
  USING (household_id IN (SELECT public.get_my_household_ids()))
  WITH CHECK (household_id IN (SELECT public.get_my_household_ids()));
