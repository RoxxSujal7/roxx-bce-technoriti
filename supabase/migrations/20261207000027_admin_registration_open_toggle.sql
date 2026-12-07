-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Admin-Controlled Public Registration & Sign-Up Gate
-- Adds `registration_open` to public.pricing_settings (readable by anon/auth)
-- and an audited admin/super_admin RPC `admin_set_registration_open_tx`.
-- ============================================================================

ALTER TABLE public.pricing_settings
  ADD COLUMN IF NOT EXISTS registration_open BOOLEAN NOT NULL DEFAULT true;

UPDATE public.pricing_settings
SET registration_open = true,
    updated_at = NOW()
WHERE id = 'default'
  AND registration_open IS DISTINCT FROM true;

CREATE OR REPLACE FUNCTION public.admin_set_registration_open_tx(
  p_actor_id UUID,
  p_registration_open BOOLEAN
)
RETURNS public.pricing_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_before public.pricing_settings%ROWTYPE;
  v_after public.pricing_settings%ROWTYPE;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_actor.is_active = false OR v_actor.role NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_registration_open IS NULL THEN
    RAISE EXCEPTION 'registration_open boolean is required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.pricing_settings (id, first_team_fee_inr, repeat_team_fee_inr, registration_open)
  VALUES ('default', 250, 100, true)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_before FROM public.pricing_settings WHERE id = 'default' FOR UPDATE;

  UPDATE public.pricing_settings
  SET registration_open = p_registration_open,
      updated_by = p_actor_id,
      updated_at = NOW()
  WHERE id = 'default'
  RETURNING * INTO v_after;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor.role,
    'REGISTRATION_GATE_UPDATED',
    'pricing_settings',
    'default',
    jsonb_build_object(
      'before', jsonb_build_object('registration_open', v_before.registration_open),
      'after', jsonb_build_object('registration_open', v_after.registration_open)
    )
  );

  RETURN v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_registration_open_tx(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_registration_open_tx(UUID, BOOLEAN) TO service_role;
