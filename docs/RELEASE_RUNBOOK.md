# TECHNORITI '27 — `fix/security` Production Deploy & Rollback Runbook

> **Security Rule:** Configuration names and read-only SQL queries only — never store or paste secret values, tokens, passwords, or participant PII here.

---

## 1. Staging vs Production Boundary

- **Staging (`kfsqzjodrkmrgjugjxxs`):** Keep `npx supabase@latest db push --remote=kfsqzjodrkmrgjugjxxs` for staging only.
- **Production (`lcrbreoqpperthyyxqvj`):** Apply the 3 pending migrations **manually in Supabase Dashboard → SQL Editor** after taking a database backup. Do **not** run `supabase db push` or `supabase migration repair` on production.

---

## 2. SQL Editor Safety Audit (All 3 Pending Migrations)

All 3 files can be pasted directly into the Supabase Dashboard SQL Editor **as-is** (zero changes needed to the `.sql` files):

| File | Size | `psql` Meta-Commands | `CREATE INDEX CONCURRENTLY` | Explicit `BEGIN`/`COMMIT` | Half-Failure / Re-Run Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `20261213000001_phase05_security_hardening.sql` | 2,542 lines (93.6 KB) | None | None | None | If a statement fails mid-script outside an implicit transaction, earlier statements stay committed; safe to fix the blocker and **re-run from the top** (`IF NOT EXISTS`, `DROP ... IF EXISTS`, `CREATE OR REPLACE`, `ON CONFLICT DO NOTHING`). |
| `20261214000001_hold_24h.sql` | 322 lines (11.4 KB) | None | None | None | Only `CREATE OR REPLACE FUNCTION`, `REVOKE`, `GRANT` — 100% idempotent to re-run (must apply **after** `20261213000001`). |
| `20261214000002_no_hold_expiry_and_closing_reminders.sql` | 893 lines (31.8 KB) | None | None | None | Safe to re-run (`ADD COLUMN IF NOT EXISTS`, `DROP ... IF EXISTS`, `CREATE OR REPLACE FUNCTION`, `CREATE INDEX IF NOT EXISTS`). **Ordering rule:** never re-run an earlier file after a later file succeeds without re-running the later file(s) right after. |

---

## 3. Production Pre-Checks & Post-Migration Verification Queries

*(Pre-checks passed cleanly with 0 duplicate UTRs, 0 bad statuses, 0 pending members, `pricing_settings` `default` row `registration_open=false`, `signup_open=true`, `signin_open=true`, and all 19 earlier migrations verified present.)*

### After Migration 1 — `20261213000001_phase05_security_hardening.sql`
Run this single read-only query in SQL Editor and confirm every row reports `PASS`:

```sql
SELECT check_name, verdict, result
FROM (
  SELECT 1 AS ord, 'utr_ledger_table_and_count' AS check_name,
    CASE WHEN to_regclass('private.utr_ledger') IS NOT NULL THEN 'PASS' ELSE 'FAIL' END AS verdict,
    COALESCE((SELECT COUNT(*)::text FROM private.utr_ledger), 'missing') AS result
  UNION ALL
  SELECT 2, 'active_payments_partial_unique_index',
    CASE WHEN EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'payments' AND indexname = 'uq_payments_utr_number_active')
          AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.payments'::regclass AND conname = 'uq_payments_utr_number')
         THEN 'PASS' ELSE 'FAIL' END,
    'uq_payments_utr_number_active present, old constraint removed'
  UNION ALL
  SELECT 3, 'member_payment_status_refund_check',
    CASE WHEN (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.registration_members'::regclass AND conname = 'registration_members_payment_status_check') LIKE '%REFUND_REVIEW%'
          AND (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.registration_members'::regclass AND conname = 'registration_members_payment_status_check') LIKE '%REFUNDED%'
         THEN 'PASS' ELSE 'FAIL' END,
    COALESCE((SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.registration_members'::regclass AND conname = 'registration_members_payment_status_check'), 'missing')
  UNION ALL
  SELECT 4, 'enforce_coordinator_mfa_column',
    CASE WHEN EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'private' AND table_name = 'security_settings' AND column_name = 'enforce_coordinator_mfa'
    ) THEN 'PASS' ELSE 'FAIL' END,
    COALESCE((SELECT enforce_coordinator_mfa::text FROM private.security_settings WHERE id = 1), 'no row')
  UNION ALL
  SELECT 5, 'phase05_functions_and_hooks_present',
    CASE WHEN to_regprocedure('private.claim_utr_for_owner(text,uuid,text,uuid,text)') IS NOT NULL
          AND to_regprocedure('public.admin_release_utr_tx(uuid,text,text)') IS NOT NULL
          AND to_regprocedure('private.hook_before_user_created(jsonb)') IS NOT NULL
          AND to_regprocedure('private.hook_custom_access_token(jsonb)') IS NOT NULL
          AND to_regprocedure('public.get_mfa_policies()') IS NOT NULL
         THEN 'PASS' ELSE 'FAIL' END,
    'claim_utr_for_owner(5), admin_release_utr_tx, both hooks, get_mfa_policies'
) v ORDER BY ord;
```

### After Migration 2 — `20261214000001_hold_24h.sql`
Run and confirm `PASS`:

```sql
SELECT
  'hold_24h_applied' AS check_name,
  CASE WHEN pg_get_functiondef('private.is_member_slot_active(text,text,timestamp with time zone)'::regprocedure) LIKE '%24 hours%'
        AND pg_get_functiondef('private.is_member_slot_active(text,text,timestamp with time zone)'::regprocedure) NOT LIKE '%30 minutes%'
        AND pg_get_functiondef('public.submit_member_utr_tx(uuid,uuid,text,text)'::regprocedure) LIKE '%24 hours%'
       THEN 'PASS' ELSE 'FAIL' END AS verdict,
  'is_member_slot_active + submit_member_utr_tx use 24 hours' AS result;
```

### After Migration 3 — `20261214000002_no_hold_expiry_and_closing_reminders.sql`
Run and confirm every row reports `PASS`:

```sql
SELECT check_name, verdict, result
FROM (
  SELECT 1 AS ord, 'registration_closes_at_column' AS check_name,
    CASE WHEN EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'pricing_settings' AND column_name = 'registration_closes_at'
    ) THEN 'PASS' ELSE 'FAIL' END AS verdict,
    COALESCE((SELECT registration_closes_at::text FROM public.pricing_settings WHERE id = 'default'), 'NULL (no auto-close set)') AS result
  UNION ALL
  SELECT 2, 'no_hold_expiry_slot_logic',
    CASE WHEN pg_get_functiondef('private.is_member_slot_active(text,text,timestamp with time zone)'::regprocedure) LIKE '%PENDING_PAYMENT%'
          AND pg_get_functiondef('private.is_member_slot_active(text,text,timestamp with time zone)'::regprocedure) NOT LIKE '%24 hours%'
          AND pg_get_functiondef('private.is_member_slot_active(text,text,timestamp with time zone)'::regprocedure) NOT LIKE '%30 minutes%'
         THEN 'PASS' ELSE 'FAIL' END,
    'PENDING_PAYMENT active without time expiry'
  UNION ALL
  SELECT 3, 'is_registration_open_now_and_7arg_gates_tx',
    CASE WHEN to_regprocedure('private.is_registration_open_now()') IS NOT NULL
          AND (SELECT COUNT(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
               WHERE n.nspname = 'public' AND p.proname = 'admin_set_portal_gates_tx') = 1
          AND to_regprocedure('public.admin_set_portal_gates_tx(uuid,boolean,boolean,boolean,boolean,timestamp with time zone,boolean)') IS NOT NULL
         THEN 'PASS' ELSE 'FAIL' END,
    'is_registration_open_now + single 7-arg admin_set_portal_gates_tx'
  UNION ALL
  SELECT 4, 'team_size_shrink_trigger_and_reminder_index',
    CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.registrations'::regclass AND tgname = 'trg_registrations_team_size_shrink')
          AND EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'email_notifications' AND indexname = 'idx_email_notifications_event_updated')
         THEN 'PASS' ELSE 'FAIL' END,
    'trg_registrations_team_size_shrink + idx_email_notifications_event_updated'
) v ORDER BY ord;
```

---

## 4. Production Secrets Checklist (Verify Before Deploying Edge Functions)

Confirm **names only** in **Supabase Dashboard → Edge Functions → Secrets** (and **Vercel → Settings → Environment Variables** for `REACT_APP_*`):

- **Cloudflare Turnstile (Real Production Keys ONLY — never `1x0000000000000000000000000000000AA` / `1x00000000000000000000AA` test keys):**
  - Supabase Secret: `TURNSTILE_SECRET_KEY` (real secret — `auth-email-gate` fails closed `503` if missing)
  - Vercel Env Var: `REACT_APP_TURNSTILE_SITE_KEY` (matching real site key — set before deploying frontend)
- **Device & Origin Hardening:**
  - `DEVICE_TOKEN_SECRET` (required non-empty HMAC secret; leave `ALLOW_INSECURE_LOCAL_DEV` unset)
  - `DEVICE_TOKEN_SECRET_PREVIOUS` (optional comma-separated prior secret(s) if rotating `DEVICE_TOKEN_SECRET`)
  - `ALLOWED_ORIGINS` (exact production origin(s), e.g. `https://technoritibce.in`)
- **Portal & MFA Flags (Keep Current Values):**
  - `REGISTRATION_OPEN` (`false` or unset while registration stays closed)
  - `ENFORCE_PRIVILEGED_MFA` — **leave as currently configured** (do not change)
  - `ENFORCE_COORDINATOR_MFA` — **leave as currently configured / unset** (do not change)
- **Existing Email, UPI & Telegram:**
  - `RESEND_API_KEY`, `EMAIL_FROM`, `UPI_VPA`, `UPI_PAYEE_NAME`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`
- **DEFERRED Until Closing Date Is Set:**
  - Do **not** set `REMINDER_CRON_SECRET` (or `REMINDER_DAILY_CAP`) yet. While unset, `send-closing-reminders` fails closed (`503 UNCONFIGURED`) and `.github/workflows/closing-reminders.yml` cannot send emails.

---

## 5. Step-by-Step Deploy Order, Student Impact (`registration_open=false`), Open Tabs & Smoke Tests

### Step 1 — Confirm Production Secrets & Vercel Env Vars
- Verify all Section 4 secrets exist in Supabase Dashboard and `REACT_APP_TURNSTILE_SITE_KEY` / `REACT_APP_SITE_URL` / `REACT_APP_REGISTRATION_OPEN=false` exist in Vercel.
- **Smoke Test:** `npx supabase@latest secrets list --project-ref lcrbreoqpperthyyxqvj` shows all required secret names (`REMINDER_CRON_SECRET` absent).
- **Student / Open-Tab Behavior:** No user-visible change yet.

### Step 2 — Backup Database & Apply 3 Migrations Manually in SQL Editor
- Take a Supabase database backup first.
- Apply `20261213000001` -> run Migration 1 verification query (`PASS`).
- Apply `20261214000001` -> run Migration 2 verification query (`PASS`).
- Apply `20261214000002` -> run Migration 3 verification query (`PASS`).
- **Student / Open-Tab Behavior (`registration_open=false`):** Creating registrations, joining teams, submitting UTRs, updating stays/teams, and removing teammates remain blocked server-side (`REGISTRATION_OPEN` / `is_registration_open_now()`). Existing signed-in participants can still view `/dashboard` and `/verify/:code`. Note `admin_set_portal_gates_tx` keeps defaults on args 6–7 so the still-deployed `main` `manage-competitions` function stays compatible until Step 3.

### Step 3 — Deploy All 15 Supabase Edge Functions
```bash
npx supabase@latest functions deploy --project-ref lcrbreoqpperthyyxqvj \
  auth-email-gate create-registration device-init get-admin-registrations \
  get-coordinator-registrations get-my-registrations join-registration \
  manage-admins manage-competitions manage-documents send-closing-reminders \
  submit-utr update-registration verify-pass verify-payment
```
- **Smoke Test:** Confirm all 15 functions show active updated deployments in Supabase Dashboard (and `send-closing-reminders` returns `503` if unconfigured).
- **Student / Open-Tab Behavior (`registration_open=false`):** Immediately run Steps 4 and 5 right after this step! Because new `auth-email-gate` enforces real `TURNSTILE_SECRET_KEY` on `provider-check`, signup, OTP, and password recovery, **both the pre-cutover frontend and old open `/signin` / `/signup` tabs** that omit `captcha_token` will receive HTTP `403 captcha_failed` until Vercel deploys Step 5 and users refresh. Admin login (`/admin` -> `signInWithPassword`) and already signed-in Dashboard sessions keep working; old open tabs auto-refresh invalid/rotated device cookies via `X-Device-Token-Status`.

### Step 4 — Enable Postgres Auth Hooks
In **Supabase Dashboard → Authentication → Hooks**:
- **Before User Created** (`before_user_created`): `private.hook_before_user_created`
- **Custom Access Token** (`custom_access_token`): `private.hook_custom_access_token`
- **Immediate Smoke Test (Run All 3 Right Here):**
  1. **Admin login** (`/admin` email + password + TOTP MFA if enrolled).
  2. **Existing participant login** (email/password or OTP with `signin_open=true`).
  3. **New signup** (test email signup with `signup_open=true` -> account + profile created).
- **Student / Open-Tab Behavior:** Already logged-in participant sessions keep their existing JWT until refresh; new logins/signups pass through the hooks (`signup_open=true`, `signin_open=true`, staff exempt if `signin_open=false` is ever toggled).

### Step 5 — Deploy Vercel Frontend (`fix/security` -> `main` Only When Ready)
- Merge approved `fix/security` into `main` so Vercel builds with `npm run build` (`tsc --noEmit && craco build`).
- **Smoke Test:** Load live site, hard-refresh `/signin`, confirm Cloudflare Turnstile solves and email lookup succeeds (`HTTP 200` on `auth-email-gate?action=provider-check`), zero console errors.
- **Student / Open-Tab Behavior:** Users on stale open `/signin` tabs recover immediately upon reloading the tab. New registrations/joins/UTRs stay blocked while `registration_open=false`.

---

## 6. Rollback Plan (Per Step)

- **Step 5 Rollback (Vercel Frontend):** In **Vercel → Deployments**, **Promote / Instant Rollback** to the prior production deployment (or revert the merge on `main`). *(Note: if rolling back the frontend to pre-Turnstile `main`, you must also roll back `auth-email-gate` in Step 3 so `provider-check` does not reject the old frontend.)*
- **Step 4 Rollback (Auth Hooks — DO THIS FIRST IF LOGIN/SIGNUP BREAKS):** In **Supabase Dashboard → Authentication → Hooks**, immediately toggle off **Before User Created** and **Custom Access Token** (restores direct GoTrue login/signup in seconds without touching DB tables or Edge Functions).
- **Step 3 Rollback (Edge Functions):** From a clean checkout of the previous `main` commit, run `npx supabase@latest functions deploy --project-ref lcrbreoqpperthyyxqvj <functions...>` to restore prior Edge handler code.
- **Step 2 Rollback (SQL Migrations — Forward-Only, Cannot Automatically "Down-Migrate"):**
  - `20261213000001`, `20261214000001`, and `20261214000002` **cannot be undone via CLI rollback**.
  - **Option A (Full DB revert):** Restore the pre-deploy Supabase database backup taken before Step 2.
  - **Option B (Targeted SQL revert if hooks/functions already rolled back):** Disable both Auth Hooks in Dashboard first, then apply a new forward SQL script restoring prior function definitions from `main` (and only drop new constraints/triggers if needed).
- **Step 1 Rollback (Secrets):** Restore previous secret values (`DEVICE_TOKEN_SECRET_PREVIOUS` lets existing tokens transition cleanly) or delete newly added secrets (`TURNSTILE_SECRET_KEY` / `REMINDER_CRON_SECRET`).

---

## 7. Final Post-Release Smoke Test Checklist & Untested Scope

### Run After Cutover Completes
- [ ] **Admin Panel (`/admin`):** Sign in as `super_admin`/`admin`; confirm registrations table loads, portal gates show `registration_open=false`, `signup_open=true`, `signin_open=true`, and Closing Date input renders (still unset).
- [ ] **Registration & Events While Closed:** Open `/events` and `/register` as a signed-in participant; confirm closed state is shown cleanly and new registration / join / UTR actions are rejected.
- [ ] **Auth Flows:** Verify Admin login (`/admin`), existing participant login (`/signin` with real Turnstile), and a test participant signup (`/signin` Sign Up tab).
- [ ] **Later, When Ready to Set a Closing Date:** Set `registration_closes_at` in Admin Dashboard, set `REMINDER_CRON_SECRET` in Supabase + GitHub repository secrets, enable `.github/workflows/closing-reminders.yml` on `main`, and run **workflow_dispatch with `dry_run = true`** first to verify `totalIncompleteTeams`, `dueCount`, and `remainingDailyBudget` before any live reminder send.

### Explicitly NOT YET TESTED Anywhere (Before Live Run)
- **Live transactional / reminder email delivery via Resend** (`send-closing-reminders` was verified with mocks and a `dryRun`; no live Resend API email has been sent).
- **Live Google OAuth login through the new Postgres Auth Hooks** (`hook_before_user_created` / `hook_custom_access_token` were verified against GoTrue HTTP on staging, while Google OAuth click-through was `NOT RUN`).
- **Scheduled GitHub Actions cron execution** (`.github/workflows/closing-reminders.yml` runs on schedule `30 3 * * *` only after merging to the default branch `main` and setting GitHub Secrets).
