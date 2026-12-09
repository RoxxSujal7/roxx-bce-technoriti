-- ============================================================================
-- Migration: 20261209000007_rate_limit_check_team_name_availability.sql
-- Problem:   public.check_team_name_availability is called directly from
--            Register.jsx before the user signs in (and from Dashboard.jsx when
--            signed in), so it grants EXECUTE to anon and authenticated. Without
--            rate limiting, an anonymous caller could probe team names at high
--            frequency via PostgREST /rest/v1/rpc/check_team_name_availability.
-- Fix:       Keep anon + authenticated EXECUTE (required because /register runs
--            live availability checks before sign-in), switch volatility from
--            STABLE to VOLATILE so it can reuse public.check_and_increment_rate_limit
--            on public.rate_limits (60 req / 60s per auth.uid(), or 30 req / 60s
--            per caller IP / anon bucket). Raises P0001 on rate limit so
--            Register.jsx shows status='error' instead of falsely marking names
--            as 'taken'. Zero table/data changes.
-- Trade-off: Keeping anon EXECUTE preserves pre-login UX on /register, meaning
--            an anonymous client (up to 30 req/min per IP bucket, or shared
--            'anon:unknown' if gateway IP headers are absent) can still check
--            single names; revoking anon altogether would force login first.
-- Rollback:  Re-run CREATE OR REPLACE FUNCTION public.check_team_name_availability(
--            TEXT, TEXT[], UUID) from
--            supabase/migrations/20261204000017_unique_team_name_per_event.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_team_name_availability(
  p_team_name TEXT,
  p_competition_ids TEXT[],
  p_exclude_registration_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_norm_name TEXT := lower(trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g')));
  v_comp_ids TEXT[] := ARRAY[]::TEXT[];
  v_conflicts TEXT[] := ARRAY[]::TEXT[];
  v_uid UUID := auth.uid();
  v_headers_raw TEXT := NULLIF(current_setting('request.headers', true), '');
  v_headers_json JSONB;
  v_client_ip TEXT := 'unknown';
  v_bucket TEXT;
  v_allowed BOOLEAN := false;
BEGIN
  IF v_uid IS NULL AND v_headers_raw IS NOT NULL THEN
    BEGIN
      v_headers_json := v_headers_raw::jsonb;
      v_client_ip := COALESCE(
        NULLIF(trim(COALESCE(v_headers_json ->> 'cf-connecting-ip', '')), ''),
        NULLIF(trim(COALESCE(v_headers_json ->> 'x-real-ip', '')), ''),
        'unknown'
      );
    EXCEPTION WHEN OTHERS THEN
      v_client_ip := 'unknown';
    END;
  END IF;

  v_bucket := CASE
    WHEN v_uid IS NOT NULL THEN 'team_name_avail:uid:' || v_uid::text
    ELSE 'team_name_avail:anon:' || left(regexp_replace(v_client_ip, '[^0-9A-Fa-f:.]', '', 'g'), 64)
  END;

  SELECT rl.allowed INTO v_allowed
  FROM public.check_and_increment_rate_limit(
    v_bucket,
    CASE WHEN v_uid IS NOT NULL THEN 60 ELSE 30 END,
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

REVOKE ALL ON FUNCTION public.check_team_name_availability(TEXT, TEXT[], UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_team_name_availability(TEXT, TEXT[], UUID) TO anon, authenticated, service_role;
