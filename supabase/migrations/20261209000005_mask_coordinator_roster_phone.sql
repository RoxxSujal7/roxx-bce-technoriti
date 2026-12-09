-- ============================================================================
-- Migration: 20261209000005_mask_coordinator_roster_phone.sql
-- Problem:   get_coordinator_roster_page (20261207000025) returned raw leader
--            phone numbers (r.phone) to coordinators via
--            get-coordinator-registrations, violating privacy minimization
--            (MASK_COORDINATOR_PHONE = yes).
-- Fix:       Add p_mask_phone BOOLEAN DEFAULT true to get_coordinator_roster_page
--            (failing closed by masking to '******' || last 4 digits when
--            p_mask_phone is true, while allowing admin/super_admin callers in
--            get-coordinator-registrations to pass p_mask_phone => false).
--            Drop the old 3-arg overload to avoid PostgREST ambiguity and keep
--            EXECUTE restricted to service_role only. No data changes.
-- Risk:      Low — Admin.jsx renders r.phone directly in the coordinator table
--            cell and StaffList.jsx does not read phone; admins keep full phone
--            once the paired get-coordinator-registrations Edge Function is
--            redeployed (until then, default true masks phone safely).
-- Rollback:  DROP FUNCTION IF EXISTS public.get_coordinator_roster_page(text[], integer, integer, boolean);
--            and re-run CREATE OR REPLACE FUNCTION public.get_coordinator_roster_page(
--            text[], integer, integer) from
--            supabase/migrations/20261207000025_per_arena_team_size_and_names.sql
--            plus REVOKE ALL / GRANT EXECUTE TO service_role.
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_coordinator_roster_page(text[], integer, integer);

CREATE OR REPLACE FUNCTION public.get_coordinator_roster_page(
  p_competition_ids text[] DEFAULT ARRAY[]::text[],
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 20,
  p_mask_phone boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_filter TEXT[] := COALESCE(p_competition_ids, ARRAY[]::TEXT[]);
  v_offset INTEGER := GREATEST(0, COALESCE(p_offset, 0));
  v_limit INTEGER := GREATEST(1, LEAST(100, COALESCE(p_limit, 20)));
  v_mask BOOLEAN := COALESCE(p_mask_phone, true);
  v_total BIGINT := 0;
  v_rows JSONB := '[]'::jsonb;
BEGIN
  WITH matched AS (
    SELECT r.id, r.created_at
    FROM public.registrations r
    WHERE cardinality(v_filter) = 0
       OR EXISTS (
         SELECT 1
         FROM public.registration_arenas ra
         WHERE ra.registration_id = r.id
           AND ra.competition_id = ANY(v_filter)
       )
  )
  SELECT COUNT(*)::BIGINT INTO v_total FROM matched;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'pass_code', r.pass_code,
        'team_name', r.team_name,
        'full_name', r.full_name,
        'roll_number', r.roll_number,
        'phone', CASE
          WHEN v_mask THEN
            CASE
              WHEN length(regexp_replace(COALESCE(r.phone, ''), '\D', '', 'g')) >= 4
              THEN '******' || right(regexp_replace(r.phone, '\D', '', 'g'), 4)
              ELSE ''
            END
          ELSE r.phone
        END,
        'college', r.college,
        'branch', r.branch,
        'primary_arena_id', r.primary_arena_id,
        'team_size', r.team_size,
        'accommodation_id', r.accommodation_id,
        'status', r.status,
        'created_at', r.created_at,
        'primary_competition', CASE
          WHEN pc.id IS NULL THEN NULL
          ELSE jsonb_build_object('id', pc.id, 'title', pc.title)
        END,
        'arenas', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'competition_id', ra.competition_id,
                'is_primary', ra.is_primary,
                'team_name', ra.team_name,
                'team_size', ra.team_size,
                'competition', CASE
                  WHEN ac.id IS NULL THEN NULL
                  ELSE jsonb_build_object('id', ac.id, 'title', ac.title)
                END
              )
              ORDER BY ra.is_primary DESC, ra.competition_id ASC
            )
            FROM public.registration_arenas ra
            LEFT JOIN public.competitions ac ON ac.id = ra.competition_id
            WHERE ra.registration_id = r.id
          ),
          '[]'::jsonb
        )
      )
      ORDER BY r.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT r.*
    FROM public.registrations r
    WHERE cardinality(v_filter) = 0
       OR EXISTS (
         SELECT 1
         FROM public.registration_arenas ra
         WHERE ra.registration_id = r.id
           AND ra.competition_id = ANY(v_filter)
       )
    ORDER BY r.created_at DESC
    OFFSET v_offset
    LIMIT v_limit
  ) r
  LEFT JOIN public.competitions pc ON pc.id = r.primary_arena_id;

  RETURN jsonb_build_object(
    'total', v_total,
    'rows', v_rows
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_coordinator_roster_page(text[], integer, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_coordinator_roster_page(text[], integer, integer, boolean) TO service_role;
