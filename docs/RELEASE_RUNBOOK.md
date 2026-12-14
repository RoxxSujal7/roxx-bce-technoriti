# TECHNORITI '27 — Production Release & Rollback Runbook

> **Security Rule:** This document lists **configuration names and read-only verification queries only** — never store or paste actual secret values, tokens, passwords, or participant PII here.

---

## 1. Database Migration Workflow (Staging vs Production)

- **Staging (`kfsqzjodrkmrgjugjxxs`) ONLY:** Keep `npx supabase@latest db push --remote=kfsqzjodrkmrgjugjxxs` for staging verification.
- **Production (`lcrbreoqpperthyyxqvj`):** Earlier production migrations were applied via Dashboard/MCP under wall-clock timestamps rather than repo timestamps. **Do NOT run `supabase migration repair` or `supabase db push` against production.** Apply only the 3 missing `20261213+` migrations **manually in Supabase Dashboard → SQL Editor**, in exact order, after taking a backup and passing every read-only pre-check below.

---

## 2. Production Pre-Check Queries (Run Read-Only Before Applying SQL)

Run these read-only `SELECT` checks in **Production SQL Editor (`lcrbreoqpperthyyxqvj`)** after taking a database backup:

### Pre-checks for `20261213000001_phase05_security_hardening.sql`
What could fail or surprise on production data:
- **Cross-column duplicate normalized UTRs (`23505` abort):** Lines 33–58 abort the migration if any normalized UTR appears more than once across `payments.utr_number`, `registration_members.utr_number`, `registrations.leader_accommodation_utr_number`, and `registration_members.accommodation_utr_number`.
- **Duplicate non-rejected rows in `public.payments`:** `CREATE UNIQUE INDEX uq_payments_utr_number_active ON public.payments (utr_number) WHERE status <> 'REJECTED'` fails if two non-rejected `payments` rows share the same raw `utr_number`.
- **Non-12-digit UTR strings / missing `profiles` rows during ledger backfill:** Only `^\d{12}$` normalized UTRs backfill into `private.utr_ledger`, and `utr_ledger.owner_user_id` references `public.profiles(id)`.
- **Unexpected `registration_members.payment_status` values:** Adding `registration_members_payment_status_check` fails if any row has a status outside `('PENDING_PAYMENT','PENDING_VERIFICATION','VERIFIED','REJECTED','REFUND_REVIEW','REFUNDED')`.
- **Coordinator MFA readiness:** `enforce_coordinator_mfa` defaults to `false` so staff are not locked out immediately, while `private.enable_coordinator_mfa_policy()` refuses cutover until every active coordinator has a verified MFA factor.

```sql
-- 1A. Duplicate normalized UTRs across all 4 columns (must return 0 rows)
SELECT norm_utr, COUNT(*) AS occurrences, array_agg(src ORDER BY src) AS sources
FROM (
  SELECT upper(regexp_replace(coalesce(p.utr_number, ''), '\s+', '', 'g')) AS norm_utr,
         'payments:' || p.id::text || ':' || p.status AS src
  FROM public.payments p WHERE p.utr_number IS NOT NULL
  UNION ALL
  SELECT upper(regexp_replace(coalesce(m.utr_number, ''), '\s+', '', 'g')),
         'member:' || m.id::text || ':' || m.payment_status
  FROM public.registration_members m WHERE m.utr_number IS NOT NULL
  UNION ALL
  SELECT upper(regexp_replace(coalesce(r.leader_accommodation_utr_number, ''), '\s+', '', 'g')),
         'leader_accom:' || r.id::text || ':' || coalesce(r.leader_accommodation_payment_status, '')
  FROM public.registrations r WHERE r.leader_accommodation_utr_number IS NOT NULL
  UNION ALL
  SELECT upper(regexp_replace(coalesce(m.accommodation_utr_number, ''), '\s+', '', 'g')),
         'member_accom:' || m.id::text || ':' || coalesce(m.accommodation_payment_status, '')
  FROM public.registration_members m WHERE m.accommodation_utr_number IS NOT NULL
) t
WHERE NULLIF(norm_utr, '') IS NOT NULL
GROUP BY norm_utr
HAVING COUNT(*) > 1;

-- 1B. Malformed non-12-digit UTRs & invalid payment_status values
SELECT 'payments_bad_utr' AS kind, COUNT(*)::int AS cnt
FROM public.payments WHERE utr_number IS NOT NULL AND upper(regexp_replace(utr_number, '\s+', '', 'g')) !~ '^\d{12}$'
UNION ALL
SELECT 'member_bad_utr', COUNT(*)::int
FROM public.registration_members WHERE utr_number IS NOT NULL AND upper(regexp_replace(utr_number, '\s+', '', 'g')) !~ '^\d{12}$'
UNION ALL
SELECT 'leader_accom_bad_utr', COUNT(*)::int
FROM public.registrations WHERE leader_accommodation_utr_number IS NOT NULL AND upper(regexp_replace(leader_accommodation_utr_number, '\s+', '', 'g')) !~ '^\d{12}$'
UNION ALL
SELECT 'member_accom_bad_utr', COUNT(*)::int
FROM public.registration_members WHERE accommodation_utr_number IS NOT NULL AND upper(regexp_replace(accommodation_utr_number, '\s+', '', 'g')) !~ '^\d{12}$'
UNION ALL
SELECT 'bad_member_payment_status', COUNT(*)::int
FROM public.registration_members
WHERE payment_status IS NULL
   OR payment_status NOT IN ('PENDING_PAYMENT', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'REFUND_REVIEW', 'REFUNDED');

-- 1C. Orphan owner_user_id check & active coordinator MFA readiness
SELECT 'orphan_payment_owners' AS kind, COUNT(*)::int AS cnt
FROM public.payments p
JOIN public.registrations r ON r.id = p.registration_id
LEFT JOIN public.profiles pr ON pr.id = COALESCE(r.user_id, p.user_id)
WHERE pr.id IS NULL
UNION ALL
SELECT 'unenrolled_active_coordinators', COUNT(*)::int
FROM public.profiles p
WHERE p.role = 'coordinator' AND p.is_active = true
  AND NOT EXISTS (
    SELECT 1 FROM auth.mfa_factors f
    WHERE f.user_id = p.id AND f.status = 'verified' AND f.factor_type::text IN ('totp', 'webauthn', 'phone')
  );
```

### Pre-checks for `20261214000001_hold_24h.sql`
What could fail or surprise on production data:
- **Dependency failure:** `20261214000001` calls `private.normalize_utr` and the 5-argument `private.claim_utr_for_owner(..., 'REFUND_REVIEW')` created in `20261213000001`; running `20261214000001` before `20261213000001` fails immediately.
- **Seat re-activation side effect:** Unpaid `PENDING_PAYMENT` joins between 30 minutes and 24 hours old resume occupying seats (immediately superseded by `20261214000002` when applied right after).

### Pre-checks for `20261214000002_no_hold_expiry_and_closing_reminders.sql`
What could fail or surprise on production data:
- **Existing `PENDING_PAYMENT` holds (>30m / >24h) become permanent seat holds:** Any old unpaid teammate still in `PENDING_PAYMENT` now counts toward team capacity until removed by the team leader or registration closes. If another teammate previously took the slot while the hold was ignored, `(1 + active_members)` will already be `>= team_size`, pushing a late `submit_member_utr_tx` into `REFUND_REVIEW` and blocking `team_size` reductions via `trg_registrations_team_size_shrink`.
- **Current `pricing_settings` state:** `private.is_registration_open_now()` defaults to `false` if no `pricing_settings` row with `id = 'default'` exists, or blocks registrations/joins/UTRs if `registration_open = false`.
- **Schema prerequisites:** Requires `public.email_notifications(event_type, updated_at, status)` for `idx_email_notifications_event_updated`. Brief `ACCESS EXCLUSIVE` lock is taken on `public.pricing_settings` (`ADD COLUMN`) and `public.registrations` (`CREATE TRIGGER`).

```sql
-- 3A. Current portal flags & registration_open status
SELECT id, registration_open, signup_open, signin_open, prizes_visible
FROM public.pricing_settings
WHERE id = 'default';

-- 3B. Existing pending/unpaid member holds & any team exceeding team_size once PENDING_PAYMENT holds have no expiry
SELECT
  COUNT(*) FILTER (WHERE m.payment_status = 'PENDING_PAYMENT') AS total_pending_payment_members,
  COUNT(*) FILTER (WHERE m.payment_status = 'PENDING_PAYMENT' AND m.joined_at <= NOW() - INTERVAL '30 minutes') AS pending_payment_over_30m,
  COUNT(*) FILTER (WHERE m.payment_status = 'PENDING_VERIFICATION') AS pending_verification_members
FROM public.registration_members m;

SELECT
  r.id AS registration_id,
  r.pass_code,
  r.team_size,
  COUNT(*) FILTER (
    WHERE m.payment_status IN ('VERIFIED', 'PENDING_PAYMENT')
       OR (m.payment_status = 'PENDING_VERIFICATION' AND NULLIF(upper(regexp_replace(coalesce(m.utr_number, ''), '\s+', '', 'g')), '') IS NOT NULL)
  ) AS active_member_slots
FROM public.registrations r
JOIN public.registration_members m ON m.registration_id = r.id
GROUP BY r.id, r.pass_code, r.team_size
HAVING 1 + COUNT(*) FILTER (
  WHERE m.payment_status IN ('VERIFIED', 'PENDING_PAYMENT')
     OR (m.payment_status = 'PENDING_VERIFICATION' AND NULLIF(upper(regexp_replace(coalesce(m.utr_number, ''), '\s+', '', 'g')), '') IS NOT NULL)
) > r.team_size;

-- 3C. Confirm public.email_notifications has (event_type, updated_at, status)
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'email_notifications'
  AND column_name IN ('event_type', 'updated_at', 'status')
ORDER BY column_name;
```

---

## 3. Manual Production SQL Application Order

1. **Take a production backup** in Supabase Dashboard.
2. Verify all pre-check queries in Section 2 pass (zero duplicate normalized UTRs, valid statuses, expected `pricing_settings` flags).
3. Open **Supabase Dashboard → SQL Editor (`lcrbreoqpperthyyxqvj`)** and run these 3 files **manually in exact order** (confirming each succeeds before running the next):
   1. `supabase/migrations/20261213000001_phase05_security_hardening.sql`
   2. `supabase/migrations/20261214000001_hold_24h.sql`
   3. `supabase/migrations/20261214000002_no_hold_expiry_and_closing_reminders.sql`

---

## 4. Production Secrets Checklist (Verify BEFORE Edge/Frontend Cutover)

Configure in **Supabase Dashboard → Edge Functions → Secrets** (`npx supabase@latest secrets list --project-ref lcrbreoqpperthyyxqvj` to verify names only):

- **Core Security (Fail-Closed in Production):**
  - `ALLOWED_ORIGINS` (exact production origins, comma-separated, e.g. `https://technoritibce.in`)
  - `TURNSTILE_SECRET_KEY` (Cloudflare Turnstile secret — `auth-email-gate` fails closed with HTTP `503` if unset in production; set `TURNSTILE_SECRET_KEY` alongside `REACT_APP_TURNSTILE_SITE_KEY` **before** enabling the new frontend)
  - `DEVICE_TOKEN_SECRET` (high-entropy HMAC secret — required in non-local deployments; `ALLOW_INSECURE_LOCAL_DEV` must stay unset/`false`)
  - `DEVICE_TOKEN_SECRET_PREVIOUS` (optional comma-separated prior secret(s) during secret rotation so existing participant device cookies/tokens recover cleanly)
- **Access & MFA Gates:**
  - `REGISTRATION_OPEN` (`"true"` when open, `"false"` or unset when closed)
  - `ENFORCE_PRIVILEGED_MFA` (`"true"` for `super_admin` / `admin` only after admins have enrolled TOTP MFA)
  - `ENFORCE_COORDINATOR_MFA` (keep `"false"` or unset until all active coordinators have enrolled TOTP MFA; `gate_staff` is exempt)
- **Reminders, Email, Payments & Telegram:**
  - `REMINDER_CRON_SECRET` (random shared secret for `send-closing-reminders`)
  - `REMINDER_DAILY_CAP` (optional integer, defaults to `50` on Resend free tier)
  - `RESEND_API_KEY` (Resend API key)
  - `EMAIL_FROM` (verified Resend sender, e.g. `TECHNORITI '27 <noreply@technoritibce.in>`)
  - `UPI_VPA`, `UPI_PAYEE_NAME`
  - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (non-blocking 3s timeout; sends `pass_code`, `full_name`, `team_name`, `checkpoint`, `status`, `events` only)

---

## 5. Production Cutover Sequence (Edge Functions, Auth Hooks, Frontend, Cron)

1. **Secrets + Manual SQL (Sections 2–4):** Set secrets first, run pre-checks, back up production DB, and apply `20261213000001`, `20261214000001`, and `20261214000002` manually in the SQL Editor.
2. **Deploy All 15 Supabase Edge Functions** (all functions read `supabase/config.toml` `verify_jwt = false` + custom auth/RBAC):
   ```bash
   npx supabase@latest functions deploy --project-ref lcrbreoqpperthyyxqvj \
     auth-email-gate create-registration device-init get-admin-registrations \
     get-coordinator-registrations get-my-registrations join-registration \
     manage-admins manage-competitions manage-documents send-closing-reminders \
     submit-utr update-registration verify-pass verify-payment
   ```
3. **Enable Postgres Auth Hooks** in **Supabase Dashboard → Authentication → Hooks**:
   - **Before User Created** (`before_user_created`): Postgres function `private.hook_before_user_created`
   - **Custom Access Token** (`custom_access_token`): Postgres function `private.hook_custom_access_token`
   *(Test immediately after enabling: new signup when `signup_open` = true/false, staff login when `signin_open` = false, existing participant login.)*
4. **Deploy Frontend (Vercel):**
   - Merge approved `fix/security` into `main` only when ready to release.
   - Verify Vercel Environment Variables: `REACT_APP_SUPABASE_URL`, `REACT_APP_SUPABASE_ANON_KEY`, `REACT_APP_TURNSTILE_SITE_KEY`, `REACT_APP_REGISTRATION_OPEN`, `REACT_APP_SITE_URL` (`https://technoritibce.in`), optional `REACT_APP_UPI_VPA`, `REACT_APP_UPI_PAYEE_NAME`.
   - Confirm Vercel build command runs `npm run build` (`tsc --noEmit && craco build`).
5. **GitHub Scheduled Workflow (`.github/workflows/closing-reminders.yml`):**
   - Scheduled cron (`30 3 * * *`, 09:00 AM IST daily) **only triggers from the repository default branch (`main`)**.
   - Configure GitHub Repository Secrets: `SUPABASE_URL`, `REMINDER_CRON_SECRET` (matching Edge secret).
   - Run **Actions → Closing Team Reminders → Run workflow** with `dry_run = true` first to inspect `totalIncompleteTeams`, `dueCount`, `remainingDailyBudget`, and `unreachedBeforeCloseCount`.

---

## 6. Open-Tab Behavior & Rollback Plan

- **New backend + old open browser tabs:** Old tabs that do not acquire a fresh Turnstile token before retrying `auth-email-gate` will fail Turnstile verification and prompt to reload/solve Turnstile; device tokens recover via `DEVICE_TOKEN_SECRET_PREVIOUS` (or automatic re-init via `device-init`).
- **Frontend Rollback:** Promote the previous known-good deployment in **Vercel → Deployments** (or revert merge on `main`).
- **Disable Scheduled Reminders:** Disable **Closing Team Reminders** workflow in GitHub Actions or unset `REMINDER_CRON_SECRET`.
- **Disable Auth Hooks (Emergency Auth Recovery):** Toggle off **Before User Created** / **Custom Access Token** in **Supabase Dashboard → Authentication → Hooks** if login/signup is disrupted.
- **Emergency Close / Staff Recovery:** Set `REGISTRATION_OPEN=false`, toggle portal gates in Admin Dashboard, or keep `ENFORCE_COORDINATOR_MFA=false` if an unenrolled coordinator is locked out.
- **Edge Functions Rollback:** Redeploy the prior `main` commit's Edge Functions from a clean checkout of `main`.
- **Database Rollback:** Author a forward-only revert script in SQL Editor or restore from the pre-deploy production backup taken in Section 3.
