-- Migration: Add service_role-only RPC to look up an email's auth providers and password status
-- Used strictly server-side by the rate-limited `auth-email-gate` Edge Function (`action=provider-check`)
-- so Google-only / passwordless accounts are guided directly to Google Sign-In or Email Code
-- instead of being prompted for a password they never set.

CREATE OR REPLACE FUNCTION public.get_auth_email_providers(p_email TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_user_id UUID;
  v_has_password BOOLEAN := false;
  v_providers TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF v_email = '' THEN
    RETURN jsonb_build_object(
      'found', false,
      'has_password', false,
      'providers', '[]'::jsonb
    );
  END IF;

  SELECT
    u.id,
    (u.encrypted_password IS NOT NULL AND u.encrypted_password <> '')
  INTO v_user_id, v_has_password
  FROM auth.users AS u
  WHERE lower(u.email) = v_email
    AND u.deleted_at IS NULL
  ORDER BY (u.confirmed_at IS NOT NULL) DESC, u.created_at DESC
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'found', false,
      'has_password', false,
      'providers', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(array_agg(DISTINCT lower(i.provider)), ARRAY[]::TEXT[])
  INTO v_providers
  FROM auth.identities AS i
  WHERE i.user_id = v_user_id
    AND i.provider IS NOT NULL;

  RETURN jsonb_build_object(
    'found', true,
    'has_password', COALESCE(v_has_password, false),
    'providers', to_jsonb(COALESCE(v_providers, ARRAY[]::TEXT[]))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_auth_email_providers(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_auth_email_providers(TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.get_auth_email_providers(TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_auth_email_providers(TEXT) TO service_role;
