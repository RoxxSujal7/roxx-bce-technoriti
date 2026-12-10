-- ============================================================================
-- Migration: 20261210000013_competition_visibility_and_registration_flags.sql
-- Purpose:   Separate per-event public catalog visibility (`is_visible`,
--            "Visible for everyone") from registration availability
--            (`is_active`, "Active for registration").
-- Changes:
--   1. Add `is_visible BOOLEAN NOT NULL DEFAULT true` to `public.competitions`
--      and backfill `is_visible = is_active` on initial column creation so
--      paused legacy events (e.g. paintball) remain hidden until explicitly
--      shown by an admin.
--   2. Update `public.competitions` SELECT RLS policies (`competitions_select_anon`,
--      `competitions_select_authenticated`) to gate public reads by `is_visible = true`.
--   3. Update `public.manage_competition_update_tx(UUID, TEXT, JSONB)` to persist
--      `is_visible` independently of `is_active`.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competitions'
      AND column_name = 'is_visible'
  ) THEN
    ALTER TABLE public.competitions
      ADD COLUMN is_visible BOOLEAN NOT NULL DEFAULT true;

    UPDATE public.competitions
    SET is_visible = is_active;
  END IF;
END
$$;

DROP POLICY IF EXISTS "competitions_select_anon" ON public.competitions;
CREATE POLICY "competitions_select_anon"
  ON public.competitions
  FOR SELECT
  TO anon
  USING (is_visible = true);

DROP POLICY IF EXISTS "competitions_select_authenticated" ON public.competitions;
CREATE POLICY "competitions_select_authenticated"
  ON public.competitions
  FOR SELECT
  TO authenticated
  USING (
    is_visible = true
    OR (SELECT private.is_admin_or_super())
  );

CREATE OR REPLACE FUNCTION public.manage_competition_update_tx(
  p_actor_id UUID,
  p_competition_id TEXT,
  p_updates JSONB
)
RETURNS public.competitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_comp public.competitions%ROWTYPE;
  v_has_fee BOOLEAN := COALESCE(p_updates ? 'fee_inr', false) OR COALESCE(p_updates ? 'fee_type', false);
  v_fee INTEGER;
  v_fee_type TEXT;
  v_title TEXT;
  v_category TEXT;
  v_category_id TEXT;
  v_description TEXT;
  v_min_team INTEGER;
  v_max_team INTEGER;
  v_prize_pool TEXT;
  v_first_prize TEXT;
  v_second_prize TEXT;
  v_third_prize TEXT;
  v_venue TEXT;
  v_event_date TEXT;
  v_event_time TEXT;
  v_coordinator TEXT;
  v_coordinator_phone TEXT;
  v_cover_img TEXT;
  v_faq_questions TEXT[];
  v_faq_answers TEXT[];
BEGIN
  IF p_actor_id IS NULL OR NULLIF(trim(COALESCE(p_competition_id, '')), '') IS NULL OR p_updates IS NULL THEN
    RAISE EXCEPTION 'Invalid competition update arguments' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actor FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_actor.is_active = false OR v_actor.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF v_has_fee AND v_actor.role <> 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden: only super_admin can modify competition fees' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_comp FROM public.competitions WHERE id = trim(p_competition_id) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Competition not found: %', trim(p_competition_id) USING ERRCODE = 'P0002';
  END IF;

  IF p_updates ? 'fee_inr' THEN
    v_fee := (p_updates ->> 'fee_inr')::INTEGER;
    IF v_fee < 0 OR v_fee > 25000 THEN
      RAISE EXCEPTION 'fee_inr out of allowed bounds' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'fee_type' THEN
    v_fee_type := p_updates ->> 'fee_type';
    IF v_fee_type NOT IN ('per_member', 'per_team') THEN
      RAISE EXCEPTION 'Invalid fee_type' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'title' THEN
    v_title := trim(COALESCE(p_updates ->> 'title', ''));
    IF char_length(v_title) < 2 OR char_length(v_title) > 160 THEN
      RAISE EXCEPTION 'title must be 2 to 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'category' THEN
    v_category := trim(COALESCE(p_updates ->> 'category', ''));
    IF char_length(v_category) < 2 OR char_length(v_category) > 80 THEN
      RAISE EXCEPTION 'category must be 2 to 80 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'category_id' THEN
    v_category_id := trim(COALESCE(p_updates ->> 'category_id', ''));
    IF v_category_id NOT IN ('coding', 'robotics', 'design', 'cultural', 'gaming') THEN
      RAISE EXCEPTION 'Invalid category_id' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'description' THEN
    v_description := trim(COALESCE(p_updates ->> 'description', ''));
    IF char_length(v_description) < 5 OR char_length(v_description) > 3000 THEN
      RAISE EXCEPTION 'description must be 5 to 3000 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_min_team := CASE
    WHEN p_updates ? 'min_team_size' THEN (p_updates ->> 'min_team_size')::INTEGER
    ELSE v_comp.min_team_size
  END;
  v_max_team := CASE
    WHEN p_updates ? 'max_team_size' THEN (p_updates ->> 'max_team_size')::INTEGER
    ELSE v_comp.max_team_size
  END;
  IF v_min_team < 1 OR v_min_team > 25 OR v_max_team < 1 OR v_max_team > 25 OR v_max_team < v_min_team THEN
    RAISE EXCEPTION 'Team size limits must satisfy 1 <= min_team_size <= max_team_size <= 25' USING ERRCODE = '22023';
  END IF;

  IF p_updates ? 'prize_pool' THEN
    v_prize_pool := trim(COALESCE(p_updates ->> 'prize_pool', ''));
    IF char_length(v_prize_pool) < 1 OR char_length(v_prize_pool) > 120 THEN
      RAISE EXCEPTION 'prize_pool must be 1 to 120 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'first_prize' THEN
    v_first_prize := trim(COALESCE(p_updates ->> 'first_prize', ''));
    IF char_length(v_first_prize) > 160 THEN
      RAISE EXCEPTION 'first_prize must be at most 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'second_prize' THEN
    v_second_prize := trim(COALESCE(p_updates ->> 'second_prize', ''));
    IF char_length(v_second_prize) > 160 THEN
      RAISE EXCEPTION 'second_prize must be at most 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'third_prize' THEN
    v_third_prize := trim(COALESCE(p_updates ->> 'third_prize', ''));
    IF char_length(v_third_prize) > 160 THEN
      RAISE EXCEPTION 'third_prize must be at most 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'venue' THEN
    v_venue := trim(COALESCE(p_updates ->> 'venue', ''));
    IF char_length(v_venue) < 2 OR char_length(v_venue) > 160 THEN
      RAISE EXCEPTION 'venue must be 2 to 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'event_date' THEN
    v_event_date := trim(COALESCE(p_updates ->> 'event_date', ''));
    IF char_length(v_event_date) < 2 OR char_length(v_event_date) > 80 THEN
      RAISE EXCEPTION 'event_date must be 2 to 80 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'event_time' THEN
    v_event_time := trim(COALESCE(p_updates ->> 'event_time', ''));
    IF char_length(v_event_time) < 2 OR char_length(v_event_time) > 40 THEN
      RAISE EXCEPTION 'event_time must be 2 to 40 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'coordinator' THEN
    v_coordinator := trim(COALESCE(p_updates ->> 'coordinator', ''));
    IF char_length(v_coordinator) > 160 THEN
      RAISE EXCEPTION 'coordinator must be at most 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'coordinator_phone' THEN
    v_coordinator_phone := trim(COALESCE(p_updates ->> 'coordinator_phone', ''));
    IF char_length(v_coordinator_phone) > 80 THEN
      RAISE EXCEPTION 'coordinator_phone must be at most 80 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'cover_img' THEN
    v_cover_img := trim(COALESCE(p_updates ->> 'cover_img', ''));
    IF char_length(v_cover_img) > 500 THEN
      RAISE EXCEPTION 'cover_img must be at most 500 characters' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_cover_img) > 0 AND v_cover_img !~ '^(https?://|/)' THEN
      RAISE EXCEPTION 'cover_img must start with http://, https://, or /' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF (p_updates ? 'faq_questions') OR (p_updates ? 'faq_answers') THEN
    IF NOT (p_updates ? 'faq_questions' AND p_updates ? 'faq_answers')
       OR jsonb_typeof(p_updates -> 'faq_questions') <> 'array'
       OR jsonb_typeof(p_updates -> 'faq_answers') <> 'array' THEN
      RAISE EXCEPTION 'faq_questions and faq_answers must both be JSON arrays' USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(ARRAY_AGG(trim(x) ORDER BY ord), ARRAY[]::TEXT[])
    INTO v_faq_questions
    FROM jsonb_array_elements_text(p_updates -> 'faq_questions') WITH ORDINALITY AS t(x, ord);

    SELECT COALESCE(ARRAY_AGG(trim(x) ORDER BY ord), ARRAY[]::TEXT[])
    INTO v_faq_answers
    FROM jsonb_array_elements_text(p_updates -> 'faq_answers') WITH ORDINALITY AS t(x, ord);

    IF cardinality(v_faq_questions) <> cardinality(v_faq_answers) OR cardinality(v_faq_questions) > 15 THEN
      RAISE EXCEPTION 'faq_questions and faq_answers must have equal length (max 15)' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (SELECT 1 FROM unnest(v_faq_questions) q WHERE char_length(q) < 2 OR char_length(q) > 300)
       OR EXISTS (SELECT 1 FROM unnest(v_faq_answers) a WHERE char_length(a) < 2 OR char_length(a) > 1500) THEN
      RAISE EXCEPTION 'Each FAQ question (2..300 chars) and answer (2..1500 chars) must be non-empty' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.competitions
  SET is_active = CASE WHEN p_updates ? 'is_active' THEN (p_updates ->> 'is_active')::BOOLEAN ELSE is_active END,
      is_visible = CASE WHEN p_updates ? 'is_visible' THEN (p_updates ->> 'is_visible')::BOOLEAN ELSE is_visible END,
      title = CASE WHEN p_updates ? 'title' THEN v_title ELSE title END,
      category = CASE WHEN p_updates ? 'category' THEN v_category ELSE category END,
      category_id = CASE WHEN p_updates ? 'category_id' THEN v_category_id ELSE category_id END,
      description = CASE WHEN p_updates ? 'description' THEN v_description ELSE description END,
      min_team_size = v_min_team,
      max_team_size = v_max_team,
      prize_pool = CASE WHEN p_updates ? 'prize_pool' THEN v_prize_pool ELSE prize_pool END,
      first_prize = CASE WHEN p_updates ? 'first_prize' THEN v_first_prize ELSE first_prize END,
      second_prize = CASE WHEN p_updates ? 'second_prize' THEN v_second_prize ELSE second_prize END,
      third_prize = CASE WHEN p_updates ? 'third_prize' THEN v_third_prize ELSE third_prize END,
      venue = CASE WHEN p_updates ? 'venue' THEN v_venue ELSE venue END,
      event_date = CASE WHEN p_updates ? 'event_date' THEN v_event_date ELSE event_date END,
      event_time = CASE WHEN p_updates ? 'event_time' THEN v_event_time ELSE event_time END,
      coordinator = CASE WHEN p_updates ? 'coordinator' THEN v_coordinator ELSE coordinator END,
      coordinator_phone = CASE WHEN p_updates ? 'coordinator_phone' THEN v_coordinator_phone ELSE coordinator_phone END,
      cover_img = CASE WHEN p_updates ? 'cover_img' THEN v_cover_img ELSE cover_img END,
      faq_questions = CASE WHEN p_updates ? 'faq_questions' THEN v_faq_questions ELSE faq_questions END,
      faq_answers = CASE WHEN p_updates ? 'faq_answers' THEN v_faq_answers ELSE faq_answers END,
      fee_inr = CASE WHEN p_updates ? 'fee_inr' THEN v_fee ELSE fee_inr END,
      fee_type = CASE WHEN p_updates ? 'fee_type' THEN v_fee_type ELSE fee_type END
  WHERE id = v_comp.id
  RETURNING * INTO v_comp;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor.role,
    'COMPETITION_UPDATED',
    'competitions',
    v_comp.id,
    p_updates
  );

  RETURN v_comp;
END;
$function$;
