# TECHNORITI '27 — Production Release Runbook

> **Security Rule:** This document lists **configuration names only** — never store or paste actual secret values, tokens, passwords, or keys here.

---

## 1. Supabase Database Migrations (Apply in Exact Order)

Verify all prior migrations `001`–`018` are applied, then apply `019`–`023` in order:

1. **`20261206000019_payment_screenshots.sql` (019):** Creates private `payment-screenshots` storage bucket (2 MB cap, WebP/JPEG/PNG), adds `screenshot_path` / `pending_screenshot_path` columns, extends `submit_utr_tx` & `submit_member_utr_tx`, and adds `attach_payment_screenshot_tx`.
2. **`20261206000020_bank_payment_settings.sql` (020):** Creates `public.payment_settings` with RLS and `admin_update_payment_settings_tx` (`super_admin`-only) for institutional bank account details.
3. **`20261206000021_require_profile_for_team_join.sql` (021):** Updates `join_registration_by_code_tx` to require complete profile fields (Full Name, Registration Number, 10-digit Phone, Branch, College) before joining a team.
4. **`20261206000022_require_complete_profile_to_register.sql` (022):** Updates `create_registration_tx` to enforce complete profile fields before creating a registration or team.
5. **`20261207000023_harden_screenshot_tx_and_payment_settings_grants.sql` (023):** Hardens `attach_payment_screenshot_tx` (`ERRCODE 22023` on `VERIFIED` payments or duplicate `PENDING_VERIFICATION` screenshots when already non-NULL; `service_role`-only `EXECUTE`), and restricts `public.payment_settings` privileges (`REVOKE ALL` from `anon, authenticated`; `GRANT SELECT` to `authenticated`).

---

## 2. Supabase Edge Functions to Deploy

Deploy all 11 registration, payment, coordinator, and admin edge functions (matching `supabase/config.toml` JWT settings):

1. `create-registration`
2. `get-admin-registrations`
3. `get-coordinator-registrations`
4. `get-my-registrations`
5. `join-registration`
6. `manage-admins`
7. `manage-competitions`
8. `manage-documents`
9. `submit-utr`
10. `update-registration`
11. `verify-payment`

---

## 3. Supabase Edge Function Secrets (Names Only)

Configure via `supabase secrets set` or **Supabase Dashboard → Edge Functions → Secrets**:

- `ALLOWED_ORIGINS` (comma-separated trusted production origins)
- `REGISTRATION_OPEN` — **Leave unset** (or `"false"`) until launch; edge functions fail closed (`403 REGISTRATION_CLOSED`) unless `REGISTRATION_OPEN === "true"`.
- `ENFORCE_PRIVILEGED_MFA` — Set to `"true"` **only after** the `super_admin` has enrolled MFA (see Section 6 below).
- Optional payment/email secrets (if used): `UPI_VPA`, `UPI_PAYEE_NAME`, `RESEND_API_KEY`, `EMAIL_FROM`

---

## 4. Vercel Frontend Environment Variables (Names Only)

Configure in **Vercel Project → Settings → Environment Variables** (never put `SUPABASE_SERVICE_ROLE_KEY` or server secrets in `REACT_APP_*`):

- `REACT_APP_SUPABASE_URL`
- `REACT_APP_SUPABASE_ANON_KEY`
- `REACT_APP_REGISTRATION_OPEN` (`false` until launch)
- Optional: `REACT_APP_UPI_VPA`, `REACT_APP_UPI_PAYEE_NAME`

---

## 5. Google OAuth & Supabase Auth Redirect URLs

1. **Google Cloud Console → OAuth 2.0 Client:**
   - Authorized JavaScript origins: production site origin (`https://<domain>`).
   - Authorized redirect URIs: Supabase Auth callback URI (`https://<PROJECT_REF>.supabase.co/auth/v1/callback`).
2. **Supabase Dashboard → Authentication → URL Configuration:**
   - **Site URL:** production frontend URL (`https://<domain>`).
   - **Redirect URLs:** allowlist the exact production origin (`https://<domain>/`).

---

## 6. Strict Admin MFA Cutover & Institutional Bank Details Entry

> **WARNING:** Enabling strict MFA (`ENFORCE_PRIVILEGED_MFA` or `supabase/scripts/enable_strict_mfa.sql`) **before** the `super_admin` (and any active `admin`/`coordinator` staff) has enrolled TOTP MFA will **lock admins out** of privileged RPCs and admin endpoints.

1. Sign in as the initial `super_admin` and enroll TOTP MFA in the Admin Portal.
2. **Only after** `super_admin` MFA enrollment is verified, run `supabase/scripts/enable_strict_mfa.sql` in the SQL Editor and set Edge Function secret `ENFORCE_PRIVILEGED_MFA="true"`.
3. Open **Admin Dashboard → Payment Settings**.
3. Enter **Bank Name**, **Account Number** (6–24 digits), and **IFSC Code** (11-character format) and save (`admin_update_payment_settings_tx`).
4. Confirm the bank details render for an authenticated participant in the Dashboard payment section.

---

## 7. Brevo SMTP Configuration

Configure in **Supabase Dashboard → Authentication → SMTP Settings** (for Auth confirmation / password reset emails):

- Enable Custom SMTP.
- Set SMTP Host, Port, Username, Password / API Key, and Sender Email/Name from your Brevo SMTP credentials (store values in Supabase Dashboard only; never commit them).
- Send a test signup/reset email to verify SPF/DKIM delivery.

---

## 8. One Full Test-Payment Checklist (Staging / Pre-Launch Verification)

- [ ] Sign in with a fresh participant account; verify incomplete profile auto-prompts and locks registration/join until all 5 required fields are saved.
- [ ] Complete and save Account Profile; verify `role="status"` `"Profile saved."` confirmation appears and sidebar unlocks.
- [ ] Create a team registration; verify `TR27-...` pass code is generated and computed fee matches pricing settings.
- [ ] Prepare and upload a payment screenshot (`< 2 MB`, WebP/JPEG/PNG) and submit a 12-digit UTR; verify status transitions to `PENDING_VERIFICATION`.
- [ ] Attempt to overwrite the screenshot while `PENDING_VERIFICATION` and screenshot is already present; verify `400` (`ERRCODE 22023`) is returned.
- [ ] Sign in as `super_admin`, inspect the signed screenshot URL, and verify the payment via `verify-payment`.
- [ ] Confirm participant Dashboard shows `VERIFIED`, `has_paid_first_pass` updates, and subsequent screenshot modification is blocked (`400` / `22023`).

---

## 9. How to Open Registration

1. Set Supabase Edge Function secret `REGISTRATION_OPEN=true`.
2. Set Vercel `REACT_APP_REGISTRATION_OPEN=true` and trigger a fresh production build/redeploy from `main`.
3. Smoke-test `/#/register` and `/#/dashboard` immediately after deploy.

---

## 10. Rollback Notes

- **Emergency Close (fastest):** Set `REGISTRATION_OPEN=false` (or unset it) in Supabase Edge Function secrets to immediately block `create-registration`, `join-registration`, `submit-utr`, and `update-registration` with `403 REGISTRATION_CLOSED`; set `REACT_APP_REGISTRATION_OPEN=false` in Vercel and redeploy.
- **Frontend Rollback:** Promote the previous known-good deployment in **Vercel → Deployments**.
- **Database Rollback:** Migrations are forward-only; never edit applied migrations (`019`–`023`). If a schema/RPC change must be reverted, author a new forward migration (`024+`) restoring the prior function/policy definition.
