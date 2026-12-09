-- ============================================================================
-- Migration: 20261209000007_rate_limit_check_team_name_availability.sql
-- Problem:   public.check_team_name_availability previously granted EXECUTE
--            to anon with no rate limit, enabling unauthenticated enumeration
--            of team names per competition (Supabase Advisor WARN 0028). Client
--            IP-header bucketing on anon also risks shared-NAT/unknown-header
--            cross-user lockouts or header rotation, and supabaseClient.js falls
--            back to anon on RPC errors.
-- Fix:       Revoke EXECUTE from PUBLIC and anon (keep authenticated and
--            service_role only), require verified JWT auth.uid() (or
--            service_role), switch volatility from STABLE to VOLATILE, and
--            rate-limit strictly per server-verified auth.uid() (60 req / 60s)
--            so callers cannot rotate client headers or lock out other users.
--            Raises P0001 on rate limit (Register.jsx handles gracefully).
-- Risk:      Low — Register.jsx / Dashboard.jsx catch errors cleanly when
--            signed out (showing neutral guidance text without blocking steps)
--            and run live checks once signed in; registration submission already
--            requires sign-in. No table or data mutations.
-- Rollback:  Re-run CREATE OR REPLACE FUNCTION public.check_team_name_availability(
--            TEXT, TEXT[], UUID) and GRANT EXECUTE TO anon, authenticated,
--            service_role from
--            supabase/migrations/20261204000017_unique_team_name_per_event.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_team_name_availability(
  p_team_name TEXT,
  p_competition_ids TEXT[],
  p_exclude_registration_id UUID DEFAULT NULL::uuid
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_norm_name TEXT := lower(trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g')));
  v_comp_ids TEXT[] := ARRAY[]::TEXT[];
  v_conflicts TEXT[] := ARRAY[]::TEXT[];
  v_uid UUID := auth.uid();
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_bucket TEXT;
  v_allowed BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN
    IF v_jwt_role <> 'service_role' THEN
      RAISE EXCEPTION 'Authentication required to check team name availability' USING ERRCODE = '42501';
    END IF;
    v_bucket := 'team_name_avail:service_role';
  ELSE
    -- Strictly keyed by server-verified JWT auth.uid(); never client headers
    v_bucket := 'team_name_avail:uid:' || v_uid::text;
  END IF;

  SELECT rl.allowed INTO v_allowed
  FROM public.check_and_increment_rate_limit(
    v_bucket,
    CASE WHEN v_uid IS NOT NULL THEN 60 ELSE 120 END,
    60
  ) AS rl;

  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Too many team name availability checks. Please wait a minute and retry.'
      USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_norm_name) < 2 OR char_length(v_norm_name) > 80 THEN
    RETURN jsonb_build_object(
      'available', false,
      'reason', 'INVALID_LENGTH',
      'conflicting_competition_ids', '[]'::jsonb
    );
  END IF;

  IF p_competition_ids IS NOT NULL THEN
    SELECT COALESCE(ARRAY_AGG(DISTINCT trim(x)), ARRAY[]::TEXT[])
    INTO v_comp_ids
    FROM UNNEST(p_competition_ids) AS x
    WHERE x IS NOT NULL AND length(trim(x)) > 0;
  END IF;

  IF cardinality(v_comp_ids) = 0 THEN
    RETURN jsonb_build_object(
      'available', true,
      'conflicting_competition_ids', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(ARRAY_AGG(DISTINCT ra.competition_id ORDER BY ra.competition_id), ARRAY[]::TEXT[])
  INTO v_conflicts
  FROM public.registration_arenas ra
  WHERE ra.competition_id = ANY(v_comp_ids)
    AND length(trim(ra.team_name)) > 0
    AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = v_norm_name
    AND (p_exclude_registration_id IS NULL OR ra.registration_id <> p_exclude_registration_id);

  RETURN jsonb_build_object(
    'available', (cardinality(v_conflicts) = 0),
    'conflicting_competition_ids', to_jsonb(v_conflicts)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_team_name_availability(TEXT, TEXT[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_team_name_availability(TEXT, TEXT[], UUID) TO authenticated, service_role;
