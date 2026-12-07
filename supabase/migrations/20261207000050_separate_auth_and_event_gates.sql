-- Migration: Separate toggles for Account Sign-Up, Participant Sign-In, and Event Registration
-- Created: 2026-12-07

ALTER TABLE public.pricing_settings
  ADD COLUMN IF NOT EXISTS signup_open BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS signin_open BOOLEAN NOT NULL DEFAULT true;

UPDATE public.pricing_settings
SET signup_open = COALESCE(signup_open, true),
    signin_open = COALESCE(signin_open, true)
WHERE id = 'default';

CREATE OR REPLACE FUNCTION public.admin_set_portal_gates_tx(
  p_actor_id UUID,
  p_registration_open BOOLEAN DEFAULT NULL,
  p_signup_open BOOLEAN DEFAULT NULL,
  p_signin_open BOOLEAN DEFAULT NULL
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

  IF p_registration_open IS NULL AND p_signup_open IS NULL AND p_signin_open IS NULL THEN
    RAISE EXCEPTION 'At least one portal gate boolean is required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.pricing_settings (id, first_team_fee_inr, repeat_team_fee_inr, registration_open, signup_open, signin_open)
  VALUES ('default', 250, 100, true, true, true)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_before FROM public.pricing_settings WHERE id = 'default' FOR UPDATE;

  UPDATE public.pricing_settings
  SET registration_open = COALESCE(p_registration_open, registration_open),
      signup_open = COALESCE(p_signup_open, signup_open),
      signin_open = COALESCE(p_signin_open, signin_open),
      updated_by = p_actor_id,
      updated_at = NOW()
  WHERE id = 'default'
  RETURNING * INTO v_after;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor.role,
    'PORTAL_GATES_UPDATED',
    'pricing_settings',
    'default',
    jsonb_build_object(
      'before', jsonb_build_object(
        'registration_open', v_before.registration_open,
        'signup_open', v_before.signup_open,
        'signin_open', v_before.signin_open
      ),
      'after', jsonb_build_object(
        'registration_open', v_after.registration_open,
        'signup_open', v_after.signup_open,
        'signin_open', v_after.signin_open
      )
    )
  );

  RETURN v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_portal_gates_tx(UUID, BOOLEAN, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_portal_gates_tx(UUID, BOOLEAN, BOOLEAN, BOOLEAN) TO service_role;
