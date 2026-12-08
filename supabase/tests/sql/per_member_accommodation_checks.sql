-- ============================================================================
-- Self-check SQL assertions for 20261207000071_per_member_accommodation_modes.sql
-- Write-only verification script (run inside a rolled-back transaction in staging).
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_leader UUID := gen_random_uuid();
  v_m1 UUID := gen_random_uuid();
  v_m2 UUID := gen_random_uuid();
  v_admin UUID := gen_random_uuid();
  v_reg public.registrations;
  v_m1_res JSONB;
  v_m2_res JSONB;
  v_old_reg public.registrations;
BEGIN
  -- Seed test profiles
  INSERT INTO public.profiles (id, email, full_name, roll_number, phone, college, branch, year_of_study, role, is_active, has_paid_first_pass)
  VALUES
    (v_leader, 'leader_accom_test@example.com', 'Leader Test', '24001', '9876543210', 'BCE Bhagalpur', 'CSE', '3rd Year', 'participant', true, false),
    (v_m1, 'm1_accom_test@example.com', 'Member One', '24002', '9876543211', 'BCE Bhagalpur', 'CSE', '3rd Year', 'participant', true, false),
    (v_m2, 'm2_accom_test@example.com', 'Member Two', '24003', '9876543212', 'BCE Bhagalpur', 'ECE', '2nd Year', 'participant', true, true),
    (v_admin, 'admin_accom_test@example.com', 'Admin Test', 'ADM01', '9876543213', 'BCE Bhagalpur', 'CSE', '4th Year', 'admin', true, true);

  -- 1. Team mode: leader opts into both (175), total = 250 + 175 = 425; team of 1 works
  v_reg := public.create_registration_tx(
    v_leader, 'Leader Test', '24001', '9876543210', 'BCE Bhagalpur', 'CSE',
    'generalquiz', 3, ARRAY[]::TEXT[], 'none', NULL, 'Accom Team One', '3rd Year', NULL,
    'team', true, true
  );
  ASSERT v_reg.accommodation_payment_mode = 'team', 'Expected team mode';
  ASSERT v_reg.leader_accommodation_fee_inr = 175, 'Expected leader fee 175';
  ASSERT v_reg.computed_total_inr = 425, 'Expected team mode total 425';

  -- Member 1 joins with stay only (50) -> team mode total increases to 425 + 50 = 475
  v_m1_res := public.join_registration_by_code_tx(v_m1, v_reg.pass_code, false, true);
  SELECT * INTO v_reg FROM public.registrations WHERE id = v_reg.id;
  ASSERT v_reg.computed_total_inr = 475, 'Team mode total must include opted-in member (475)';
  ASSERT (v_m1_res->>'accommodation_payment_status') = 'not_required', 'Team mode member accom status should be not_required';

  -- Member 2 joins with neither (0 flags -> 0 / not_required)
  v_m2_res := public.join_registration_by_code_tx(v_m2, v_reg.pass_code, false, false);
  ASSERT (v_m2_res->>'accommodation_fee_inr')::INTEGER = 0, '0 flags must yield 0 fee';
  ASSERT (v_m2_res->>'accommodation_payment_status') = 'not_required', '0 flags must yield not_required';

  -- 2. Individual mode: leader switches before any payment -> leader total excludes mess/stay (250)
  v_reg := public.update_registration_tx(
    v_leader, v_reg.id, 'Leader Test', '24001', '9876543210', 'BCE Bhagalpur', 'CSE',
    'generalquiz', 3, ARRAY[]::TEXT[], 'none', 'Accom Team One', '3rd Year', NULL,
    'individual', true, true
  );
  ASSERT v_reg.accommodation_payment_mode = 'individual', 'Mode should switch to individual before payment';
  ASSERT v_reg.computed_total_inr = 250, 'Individual mode leader total must exclude mess/stay';
  ASSERT v_reg.leader_accommodation_payment_status = 'pending', 'Leader accom status should be pending';

  -- Member 1 submits accommodation UTR (50) and admin verifies it
  PERFORM public.submit_accommodation_utr_tx(v_m1, 'member', (v_m1_res->>'id')::UUID, '111122223333', NULL);
  PERFORM public.verify_accommodation_payment_tx(v_admin, 'member', (v_m1_res->>'id')::UUID, 'VERIFIED', NULL, 50);

  -- Mode switch blocked after payment submitted/verified
  BEGIN
    PERFORM public.update_registration_tx(
      v_leader, v_reg.id, 'Leader Test', '24001', '9876543210', 'BCE Bhagalpur', 'CSE',
      'generalquiz', 3, ARRAY[]::TEXT[], 'none', 'Accom Team One', '3rd Year', NULL,
      'team', true, true
    );
    RAISE EXCEPTION 'Expected mode switch to be blocked after payment';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  -- Verified amount frozen even if plan price changes
  UPDATE public.accommodation_plans SET price_per_person_inr = 90 WHERE id = 'lodging';
  ASSERT (SELECT accommodation_fee_inr FROM public.registration_members WHERE id = (v_m1_res->>'id')::UUID) = 50,
    'Verified accommodation fee must remain frozen at 50';

  -- remove_team_member keeps verified accommodation member (blocks removal) and cancels pending member
  BEGIN
    PERFORM public.remove_team_member_tx(v_leader, v_reg.id, (v_m1_res->>'id')::UUID);
    RAISE EXCEPTION 'Expected verified accommodation member removal to be blocked';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;
  PERFORM public.remove_team_member_tx(v_leader, v_reg.id, (v_m2_res->>'id')::UUID);
  ASSERT NOT EXISTS (SELECT 1 FROM public.registration_members WHERE id = (v_m2_res->>'id')::UUID),
    'Pending/unverified member should be removed';

  -- 3. Team mode lock after leader UTR & late opt-in falls to individual path
  v_reg := public.create_registration_tx(
    v_leader, 'Leader Test', '24001', '9876543210', 'BCE Bhagalpur', 'CSE',
    'blindcoding', 1, ARRAY[]::TEXT[], 'none', NULL, 'Solo Opt Out', '3rd Year', NULL,
    'team', false, false
  );
  ASSERT v_reg.computed_total_inr = 250, 'Team of 1 all opted out total should be 250';
  PERFORM public.submit_utr_tx(v_leader, v_reg.id, '444455556666');

  BEGIN
    PERFORM public.update_member_accommodation_tx(v_leader, v_reg.id, NULL, true, false);
    RAISE EXCEPTION 'Expected team-mode leader choice to be locked after UTR';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  -- 4. Old row compatibility: calling create_registration_tx with legacy signature (no mode/flags)
  v_old_reg := public.create_registration_tx(
    v_m2, 'Member Two', '24003', '9876543212', 'BCE Bhagalpur', 'ECE',
    'echess', 1, ARRAY[]::TEXT[], 'mess', NULL, 'Legacy Team', '2nd Year', NULL
  );
  ASSERT v_old_reg.accommodation_payment_mode = 'team', 'Legacy call defaults to mode team';
  ASSERT v_old_reg.leader_wants_mess = true AND v_old_reg.leader_wants_stay = false, 'Flags derived from accommodation_id';
END $$;

ROLLBACK;
