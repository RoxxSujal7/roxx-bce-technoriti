-- Migration: Allow super_admin to assign 'gate_staff' role via manage_admins_set_role_tx RPC.
-- Pairs with 20261209000008_gate_staff_role.sql which added 'gate_staff' to profiles.role check constraint.

CREATE OR REPLACE FUNCTION public.manage_admins_set_role_tx(
  p_actor_id UUID,
  p_target_id UUID,
  p_next_role TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_target public.profiles%ROWTYPE;
BEGIN
  IF p_actor_id IS NULL OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Actor and target IDs are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actor FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_actor.is_active = false OR v_actor.role <> 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden: active super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_target_id = p_actor_id THEN
    RAISE EXCEPTION 'Super admins cannot modify their own role' USING ERRCODE = '22023';
  END IF;

  IF p_next_role NOT IN ('admin', 'coordinator', 'gate_staff', 'participant') THEN
    RAISE EXCEPTION 'Invalid target role: %', COALESCE(p_next_role, 'NULL') USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_target_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target account not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.role = 'super_admin' THEN
    RAISE EXCEPTION 'Other super_admin accounts cannot be modified through API' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET role = p_next_role
  WHERE id = v_target.id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor.role,
    'ROLE_UPDATED',
    'profiles',
    v_target.id::text,
    jsonb_build_object('previous_role', v_target.role, 'new_role', p_next_role)
  );

  RETURN jsonb_build_object(
    'updated', true,
    'target_user_id', v_target.id,
    'previous_role', v_target.role,
    'role', p_next_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.manage_admins_set_role_tx(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_admins_set_role_tx(UUID, UUID, TEXT) TO service_role;
