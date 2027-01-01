-- =========================================================
-- 디스코드 봇 연동 (입출금 알림 자동 등록) 마이그레이션 (재실행 안전)
-- Supabase Dashboard > SQL Editor에 전체 복사 후 Run 하세요.
-- =========================================================

-- 디스코드 계정 ↔ 가계부(가구) 매핑. 한 디스코드 ID는 하나의 가계부에만 연결됩니다.
-- 한 가계부에는 여러 디스코드 계정(부부 각자)을 연결할 수 있습니다.
CREATE TABLE IF NOT EXISTS public.discord_links (
  discord_user_id TEXT PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  linked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  discord_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_discord_links_household
  ON public.discord_links(household_id);

-- 연동 일회용 코드 (10분 유효). 웹에서 발급 → 디스코드에서 입력.
CREATE TABLE IF NOT EXISTS public.discord_link_codes (
  code VARCHAR(12) PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '10 minutes'),
  used_at TIMESTAMPTZ
);

-- 디스코드 입금/출금 기본 계좌 (가구 단위)
ALTER TABLE public.household_settings
  ADD COLUMN IF NOT EXISTS discord_default_account_id UUID
  REFERENCES public.accounts(id) ON DELETE SET NULL;

-- 거래 출처 및 외부 ID(디스코드 메시지 ID) - 중복 등록 방지
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS source VARCHAR(20),
  ADD COLUMN IF NOT EXISTS external_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_external_id
  ON public.transactions(external_id) WHERE external_id IS NOT NULL;

-- RLS: 코드 테이블은 RPC / service_role 전용, 연동 목록은 구성원이 조회·해제 가능
ALTER TABLE public.discord_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discord_link_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View household discord_links" ON public.discord_links;
CREATE POLICY "View household discord_links" ON public.discord_links
  FOR SELECT USING (household_id IN (SELECT public.get_my_household_ids()));

DROP POLICY IF EXISTS "Delete household discord_links" ON public.discord_links;
CREATE POLICY "Delete household discord_links" ON public.discord_links
  FOR DELETE USING (household_id IN (SELECT public.get_my_household_ids()));

-- 연동 코드 발급 RPC (가구 구성원만 가능)
CREATE OR REPLACE FUNCTION public.create_discord_link_code(p_household_id UUID)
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

  DELETE FROM public.discord_link_codes
  WHERE expires_at < now() OR used_at IS NOT NULL;

  v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));

  INSERT INTO public.discord_link_codes (code, household_id, created_by)
  VALUES (v_code, p_household_id, auth.uid());

  RETURN v_code;
END;
$$;
