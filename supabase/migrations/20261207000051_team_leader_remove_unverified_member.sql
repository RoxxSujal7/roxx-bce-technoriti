-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 051: Team Leader Remove Unverified Member
-- 1. Adds remove_team_member_tx(p_actor_id, p_registration_id, p_member_id)
--    so a team leader (registrations.user_id) can remove a joined teammate
--    ONLY when that member's payment_status <> 'VERIFIED'.
-- 2. Once a member's payment_status is 'VERIFIED', removal is strictly blocked
--    at the database layer (ERRCODE 22023).
-- 3. Restricts EXECUTE to service_role only (invoked via join-registration DELETE).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.remove_team_member_tx(
  p_actor_id UUID,
  p_registration_id UUID,
  p_member_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_remaining_count INTEGER := 0;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_registration_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'registration_id and member_id are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_actor_id;

  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  -- Lock parent registration first (matches join_registration_by_code_tx lock order)
  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'Forbidden: only the team leader can remove members from this team'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_member
  FROM public.registration_members
  WHERE id = p_member_id
    AND registration_id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team member not found in this registration' USING ERRCODE = 'P0002';
  END IF;

  IF v_member.payment_status = 'VERIFIED' THEN
    RAISE EXCEPTION 'Verified team members cannot be removed by the team leader.'
      USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.registration_members
  WHERE id = v_member.id;

  SELECT COUNT(*) INTO v_remaining_count
  FROM public.registration_members
  WHERE registration_id = v_reg.id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_profile.role,
    'TEAM_MEMBER_REMOVED',
    'registrations',
    v_reg.id::text,
    jsonb_build_object(
      'pass_code', v_reg.pass_code,
      'removed_member_id', v_member.id,
      'removed_user_id', v_member.user_id,
      'removed_name', v_member.full_name,
      'previous_payment_status', v_member.payment_status,
      'occupied_slots', 1 + v_remaining_count,
      'team_size', v_reg.team_size
    )
  );

  RETURN jsonb_build_object(
    'registration_id', v_reg.id,
    'pass_code', v_reg.pass_code,
    'removed_member_id', v_member.id,
    'removed_user_id', v_member.user_id,
    'removed_name', v_member.full_name,
    'previous_payment_status', v_member.payment_status,
    'screenshot_path', v_member.screenshot_path,
    'occupied_slots', 1 + v_remaining_count,
    'team_size', v_reg.team_size
  );
END;
$$;

REVOKE ALL ON FUNCTION public.remove_team_member_tx(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_team_member_tx(UUID, UUID, UUID) TO service_role;
