-- Migration: Securely allow authenticated users to check whether their auth account has a password set.
-- Used after Email OTP verification and on Dashboard Account Profile so passwordless (OTP / OAuth)
-- users are prompted to create a password and can later sign in with email + password.

CREATE OR REPLACE FUNCTION public.get_my_auth_password_status()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_has_password BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT (encrypted_password IS NOT NULL AND encrypted_password <> '')
  INTO v_has_password
  FROM auth.users
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'has_password', COALESCE(v_has_password, false)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_auth_password_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_auth_password_status() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_my_auth_password_status() TO authenticated, service_role;
