-- Migration 020: Admin-managed institutional bank account payment settings

CREATE TABLE IF NOT EXISTS public.payment_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  bank_name TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  ifsc_code TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.payment_settings (id, bank_name, account_number, ifsc_code)
VALUES ('default', '', '', '')
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_payment_settings_updated_by
  ON public.payment_settings (updated_by)
  WHERE updated_by IS NOT NULL;

ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'payment_settings' AND policyname = 'Authenticated users can view payment settings'
  ) THEN
    CREATE POLICY "Authenticated users can view payment settings"
      ON public.payment_settings FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.admin_update_payment_settings_tx(
  p_actor_id UUID,
  p_bank_name TEXT,
  p_account_number TEXT,
  p_ifsc_code TEXT
)
RETURNS public.payment_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_before public.payment_settings%ROWTYPE;
  v_after public.payment_settings%ROWTYPE;
  v_bank_name TEXT;
  v_account_number TEXT;
  v_ifsc_code TEXT;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_actor.is_active = false OR v_actor.role <> 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden: active super_admin required' USING ERRCODE = '42501';
  END IF;

  v_bank_name := regexp_replace(btrim(COALESCE(p_bank_name, '')), '\s+', ' ', 'g');
  v_account_number := regexp_replace(upper(btrim(COALESCE(p_account_number, ''))), '\s+', '', 'g');
  v_ifsc_code := regexp_replace(upper(btrim(COALESCE(p_ifsc_code, ''))), '\s+', '', 'g');

  IF length(v_bank_name) < 2 OR length(v_bank_name) > 120 THEN
    RAISE EXCEPTION 'Bank Name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  IF v_account_number !~ '^[0-9]{6,24}$' THEN
    RAISE EXCEPTION 'Account Number must be 6 to 24 numeric digits' USING ERRCODE = '22023';
  END IF;

  IF v_ifsc_code !~ '^[A-Z]{4}0[A-Z0-9]{6}$' THEN
    RAISE EXCEPTION 'IFSC Code must be a valid 11-character IFSC (e.g. SBIN0001234)' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.payment_settings (id, bank_name, account_number, ifsc_code)
  VALUES ('default', '', '', '')
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_before FROM public.payment_settings WHERE id = 'default' FOR UPDATE;

  UPDATE public.payment_settings
  SET bank_name = v_bank_name,
      account_number = v_account_number,
      ifsc_code = v_ifsc_code,
      updated_by = p_actor_id,
      updated_at = NOW()
  WHERE id = 'default'
  RETURNING * INTO v_after;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor.role,
    'BANK_DETAILS_UPDATED',
    'payment_settings',
    'default',
    jsonb_build_object(
      'bank_name', v_after.bank_name,
      'ifsc_code', v_after.ifsc_code,
      'account_last4', right(v_after.account_number, 4)
    )
  );

  RETURN v_after;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_payment_settings_tx(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_payment_settings_tx(UUID, TEXT, TEXT, TEXT) TO service_role;
