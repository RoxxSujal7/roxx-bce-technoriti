-- Add 'gate_staff' role to public.profiles role check constraint (no data changes).
-- Manual role switch after applying migration (example for gate1):
--   UPDATE public.profiles SET role = 'gate_staff' WHERE id = (SELECT id FROM auth.users WHERE email = 'gate1@technoritibce.in');

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role = ANY (ARRAY['super_admin'::text, 'admin'::text, 'coordinator'::text, 'gate_staff'::text, 'participant'::text]));

/*
-- ROLLBACK (ensure no rows have role = 'gate_staff' before running):
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role = ANY (ARRAY['super_admin'::text, 'admin'::text, 'coordinator'::text, 'participant'::text]));
*/
