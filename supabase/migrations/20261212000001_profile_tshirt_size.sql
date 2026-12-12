-- Add mandatory T-shirt size preference ('XS', 'S', 'M', 'L', 'XL', 'XXL') on participant profiles

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tshirt_size TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_tshirt_size_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_tshirt_size_check
      CHECK (tshirt_size IS NULL OR tshirt_size IN ('XS', 'S', 'M', 'L', 'XL', 'XXL'));
  END IF;
END $$;

GRANT UPDATE (tshirt_size) ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.join_registration_by_code_tx(
  p_user_id uuid,
  p_pass_code text,
  p_accommodation_id text DEFAULT 'none'::text,
  p_accommodation_days integer DEFAULT 1,
  p_wants_mess boolean DEFAULT NULL::boolean,
  p_wants_stay boolean DEFAULT NULL::boolean
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_accom public.accommodation_plans%ROWTYPE;
  v_existing_member public.registration_members%ROWTYPE;
  v_created_member public.registration_members%ROWTYPE;
  v_clean_code TEXT := upper(trim(COALESCE(p_pass_code, '')));
  v_clean_accom_id TEXT := COALESCE(NULLIF(lower(trim(COALESCE(p_accommodation_id, ''))), ''), 'none');
  v_wants_mess BOOLEAN := false;
  v_wants_stay BOOLEAN := false;
  v_accom_days INTEGER := 1;
  v_accom_fee INTEGER := 0;
  v_member_count INTEGER := 0;
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
  v_event_fee INTEGER := 0;
  v_join_fee INTEGER := 0;
  v_member_status TEXT := 'PENDING_PAYMENT';
  v_target_comp_ids TEXT[] := ARRAY[]::TEXT[];
  v_primary_title TEXT;
  v_conflict_title TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF v_clean_code !~ '^TR27-[A-Z0-9]{4,24}$' THEN
    RAISE EXCEPTION 'Invalid team code format (expected TR27-...)' USING ERRCODE = '22023';
  END IF;

  IF v_clean_accom_id = 'none' AND (COALESCE(p_wants_mess, false) OR COALESCE(p_wants_stay, false)) THEN
    v_clean_accom_id := private.derive_accommodation_id(COALESCE(p_wants_mess, false), COALESCE(p_wants_stay, false));
  END IF;

  SELECT * INTO v_accom
  FROM public.accommodation_plans
  WHERE id = v_clean_accom_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid accommodation plan: %', v_clean_accom_id USING ERRCODE = '22023';
  END IF;

  v_wants_mess := v_accom.id IN ('mess', 'both');
  v_wants_stay := v_accom.id IN ('lodging', 'both');

  IF v_accom.id = 'none' THEN
    v_accom_days := 1;
    v_accom_fee := 0;
  ELSE
    v_accom_days := COALESCE(p_accommodation_days, 1);
    IF v_accom_days < 1 OR v_accom_days > 7 THEN
      RAISE EXCEPTION 'Stay duration must be between 1 and 7 days' USING ERRCODE = '22023';
    END IF;
    v_accom_fee := v_accom.price_per_person_inr * v_accom_days;
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE upper(pass_code) = v_clean_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No registration found with code %', v_clean_code USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(c.title, v_reg.primary_arena_id)
  INTO v_primary_title
  FROM (SELECT 1) AS _one
  LEFT JOIN public.competitions c ON c.id = v_reg.primary_arena_id;

  IF v_reg.user_id = p_user_id THEN
    RAISE EXCEPTION 'You are already registered as the team leader for %. You cannot join your own team again.',
      COALESCE(v_primary_title, v_reg.primary_arena_id)
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing_member
  FROM public.registration_members
  WHERE registration_id = v_reg.id AND user_id = p_user_id
  FOR UPDATE;

  IF FOUND THEN
    RAISE EXCEPTION 'You have already joined team % for %. You cannot join the same team or event again.',
      v_reg.pass_code, COALESCE(v_primary_title, v_reg.primary_arena_id)
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(ARRAY_AGG(DISTINCT comp_id), ARRAY[]::TEXT[])
  INTO v_target_comp_ids
  FROM (
    SELECT v_reg.primary_arena_id AS comp_id
    UNION ALL
    SELECT ra.competition_id AS comp_id
    FROM public.registration_arenas ra
    WHERE ra.registration_id = v_reg.id
  ) AS reg_comps
  WHERE comp_id IS NOT NULL AND length(trim(comp_id)) > 0;

  v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_target_comp_ids, v_reg.id);
  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'You are already registered or part of a team for %. You cannot join another team for the same event.',
      v_conflict_title
      USING ERRCODE = '22023';
  END IF;

  IF char_length(trim(COALESCE(v_profile.full_name, ''))) < 2
     OR char_length(trim(COALESCE(v_profile.roll_number, ''))) < 2
     OR regexp_replace(COALESCE(v_profile.phone, ''), '\D', '', 'g') !~ '^\d{10}$'
     OR char_length(trim(COALESCE(v_profile.branch, ''))) < 2
     OR char_length(trim(COALESCE(v_profile.college, ''))) < 2
     OR COALESCE(v_profile.year_of_study, '') NOT IN ('1st Year', '2nd Year', '3rd Year', '4th Year')
     OR COALESCE(v_profile.tshirt_size, '') NOT IN ('XS', 'S', 'M', 'L', 'XL', 'XXL') THEN
    RAISE EXCEPTION 'Complete your profile details (Full Name, College Registration Number, 10-digit Phone, Year of Study, Your T-Shirt Size, Branch, and College) before joining a team.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_first_fee := COALESCE(v_pricing.first_team_fee_inr, 250);
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  v_event_fee := CASE
    WHEN v_profile.has_paid_first_pass THEN v_repeat_fee
    ELSE v_first_fee
  END;

  v_join_fee := v_event_fee + v_accom_fee;

  v_member_status := CASE
    WHEN v_join_fee = 0 THEN 'VERIFIED'
    ELSE 'PENDING_PAYMENT'
  END;

  SELECT COUNT(*)::INTEGER INTO v_member_count
  FROM public.registration_members
  WHERE registration_id = v_reg.id;

  IF (1 + v_member_count) >= v_reg.team_size THEN
    RAISE EXCEPTION 'Team % is already full (% of % slots filled)',
      v_reg.pass_code, (1 + v_member_count), v_reg.team_size
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.registration_members (
    registration_id,
    user_id,
    full_name,
    roll_number,
    event_fee_snapshot_inr,
    accommodation_id,
    accommodation_days,
    accommodation_fee_snapshot_inr,
    wants_mess,
    wants_stay,
    accommodation_fee_inr,
    accommodation_payment_status,
    fee_inr,
    payment_status
  ) VALUES (
    v_reg.id,
    p_user_id,
    trim(v_profile.full_name),
    trim(v_profile.roll_number),
    v_event_fee,
    v_accom.id,
    v_accom_days,
    v_accom_fee,
    v_wants_mess,
    v_wants_stay,
    v_accom_fee,
    'not_required',
    v_join_fee,
    v_member_status
  )
  RETURNING * INTO v_created_member;

  IF v_join_fee = 0 AND v_profile.has_paid_first_pass = false THEN
    UPDATE public.profiles
    SET has_paid_first_pass = true,
        first_pass_verified_at = NOW()
    WHERE id = p_user_id;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'TEAM_MEMBER_JOINED',
    'registrations',
    v_reg.id::text,
    jsonb_build_object(
      'member_id', v_created_member.id,
      'pass_code', v_reg.pass_code,
      'occupied_slots', 1 + v_member_count + 1,
      'team_size', v_reg.team_size,
      'event_fee_inr', v_event_fee,
      'accommodation_id', v_accom.id,
      'accommodation_days', v_accom_days,
      'accommodation_fee_inr', v_accom_fee,
      'fee_inr', v_join_fee,
      'payment_status', v_member_status
    )
  );

  RETURN jsonb_build_object(
    'member_id', v_created_member.id,
    'registration_id', v_reg.id,
    'pass_code', v_reg.pass_code,
    'primary_arena_id', v_reg.primary_arena_id,
    'team_size', v_reg.team_size,
    'occupied_slots', 1 + v_member_count + 1,
    'role', 'member',
    'already_joined', false,
    'event_fee_inr', v_event_fee,
    'accommodation_id', v_accom.id,
    'accommodation_days', v_accom_days,
    'accommodation_fee_inr', v_accom_fee,
    'fee_inr', v_join_fee,
    'payment_status', v_member_status,
    'utr_number', NULL
  );
END;
$function$;
