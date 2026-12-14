# TECHNORITI '27 — Production Release & Rollback Runbook

> **Security Rule:** This document lists **configuration names only** — never store or paste actual secret values, tokens, passwords, or keys here.

---

## 1. Pre-Deploy Database History Alignment & Verification (Production Only)

Production (`lcrbreoqpperthyyxqvj`) had earlier migrations applied via Dashboard/MCP under wall-clock timestamps (for example `20261210110233` `remove_non_pdf_events_and_sync_catalog` and `20261210111628` `guard_duplicate_event_on_verify`), whereas repository migration files use `20261125000001`–`20261212000002` (with `remove_non_pdf_events_and_sync_catalog.sql` assigned unique version `20261209000010` in the repo).

### How `supabase db push` treats mismatches
1. Supabase CLI matches files in `supabase/migrations/` against remote `supabase_migrations.schema_migrations.version` **strictly by numeric `<version>` prefix** (never by suffix name or SQL content).
2. Any version in remote `schema_migrations` missing from `supabase/migrations/` causes `supabase db push` to abort immediately with `DbPushMissingLocalError: Remote migration versions not found in local migrations directory.`
3. Any local `<version>` missing from remote `schema_migrations` is treated as pending and executed again — even if its SQL was already applied under another timestamp.

### Safe Alignment Plan (Run Against Production ONLY After Owner Backup)
1. **Back up production database** first (Supabase Dashboard backup or read-only `pg_dump`).
2. **Inspect mismatch read-only:**
   ```bash
   npx supabase@latest migration list --remote=lcrbreoqpperthyyxqvj
   ```
   Verify that every pre-`20261213` schema object, function, and catalog row represented by local-only versions through `20261212000002` already exists in production.
3. **Revert remote-only Dashboard/MCP version records** (metadata-only; executes no SQL):
   ```bash
   npx supabase@latest migration repair --status reverted <REMOTE_ONLY_VERSIONS_INCLUDING_20261210110233_20261210111628> --remote=lcrbreoqpperthyyxqvj
   ```
4. **Mark already-applied local versions (through `20261212000002` only)** as applied (metadata-only; **never** mark `20261213000001` or `20261214*` as applied):
   ```bash
   npx supabase@latest migration repair --status applied <ALREADY_APPLIED_LOCAL_VERSIONS_THROUGH_20261212000002> --remote=lcrbreoqpperthyyxqvj
   ```
5. **Mandatory Pre-Flight Check (`db push --dry-run` BEFORE pushing):**
   ```bash
   npx supabase@latest db push --dry-run --remote=lcrbreoqpperthyyxqvj
   ```
   **Stop if `DbPushMissingLocalError` appears OR if anything other than these exact 3 pending migrations is listed:**
   1. `20261213000001_phase05_security_hardening.sql` (global `private.utr_ledger` + normalized retry-only-on-rejected-same-owner-same-record + `admin_release_utr_tx`, `REFUND_REVIEW`/`REFUNDED`, consistent capacity RPCs, `hook_before_user_created`, `hook_custom_access_token`)
   2. `20261214000001_hold_24h.sql` (intermediate hold-window revision retained chronologically)
   3. `20261214000002_no_hold_expiry_and_closing_reminders.sql` (removes hold expiry until registration closes, adds `pricing_settings.registration_closes_at`, enforces deadline server-side, creates closing-reminder logging tables/RPCs)

---

## 2. Production Secrets Checklist (Verify BEFORE Deploy)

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

## 3. Recommended Zero-Downtime Deploy Order

1. **Secrets & Duplicate-UTR Audit:**
   - Run read-only duplicate-UTR query before `20261213000001_phase05_security_hardening.sql` (if duplicates exist, decide which row keeps the UTR or release before unique index creation).
   - Set all required Supabase secrets above (`TURNSTILE_SECRET_KEY`, `DEVICE_TOKEN_SECRET`, `REMINDER_CRON_SECRET`, `ALLOWED_ORIGINS`, etc.).
2. **Pre-Flight Check & Database Push:**
   - Complete Section 1 alignment, run `npx supabase@latest db push --dry-run --remote=lcrbreoqpperthyyxqvj`, verify ONLY the 3 pending migrations (`20261213000001`, `20261214000001`, `20261214000002`) appear, then apply `npx supabase@latest db push --remote=lcrbreoqpperthyyxqvj`.
3. **Deploy All 15 Supabase Edge Functions** (all functions read `supabase/config.toml` `verify_jwt = false` + custom auth/RBAC):
   ```bash
   npx supabase@latest functions deploy --project-ref lcrbreoqpperthyyxqvj \
     auth-email-gate create-registration device-init get-admin-registrations \
     get-coordinator-registrations get-my-registrations join-registration \
     manage-admins manage-competitions manage-documents send-closing-reminders \
     submit-utr update-registration verify-pass verify-payment
   ```
   *(Critical security updates are inside `_shared/*`, `auth-email-gate`, `device-init`, `get-admin-registrations`, `join-registration`, `manage-competitions`, `send-closing-reminders`, `submit-utr`, `verify-pass`, `verify-payment`, plus existing functions redeployed so shared modules match.)*
4. **Enable Postgres Auth Hooks** in **Supabase Dashboard → Authentication → Hooks**:
   - **Before User Created** (`before_user_created`): Postgres function `private.hook_before_user_created`
   - **Custom Access Token** (`custom_access_token`): Postgres function `private.hook_custom_access_token`
   *(Test immediately after enabling: new Google/email signup when `signup_open` = true/false, existing staff login when `signin_open` = false, existing participant login.)*
5. **Deploy Frontend (Vercel):**
   - Merge approved `fix/security` into `main` only when ready to release.
   - Verify Vercel Environment Variables: `REACT_APP_SUPABASE_URL`, `REACT_APP_SUPABASE_ANON_KEY`, `REACT_APP_TURNSTILE_SITE_KEY`, `REACT_APP_REGISTRATION_OPEN`, `REACT_APP_SITE_URL` (`https://technoritibce.in`), optional `REACT_APP_UPI_VPA`, `REACT_APP_UPI_PAYEE_NAME`.
   - Confirm Vercel build command runs `npm run build` (which executes `tsc --noEmit && craco build`).
6. **GitHub Scheduled Workflow (`.github/workflows/closing-reminders.yml`):**
   - Scheduled cron (`30 3 * * *`, 09:00 AM IST daily) **only triggers from the repository default branch (`main`)**.
   - Configure GitHub Repository Secrets: `SUPABASE_URL`, `REMINDER_CRON_SECRET` (matching Edge secret).
   - Run **Actions → Closing Team Reminders → Run workflow** with `dry_run = true` first to inspect `totalIncompleteTeams`, `dueCount`, `remainingDailyBudget`, and `unreachedBeforeCloseCount` before live sends.

---

## 4. Open-Tab & Old/New Skew Behavior

- **New backend + old open browser tabs:** Old tabs that do not acquire a fresh Turnstile token before retry on `auth-email-gate` will fail Turnstile verification with a prompt to reload/solve Turnstile; device tokens recover via `DEVICE_TOKEN_SECRET_PREVIOUS` (or automatic re-init via `device-init`).
- **MFA Lockout Prevention:** Keep `ENFORCE_COORDINATOR_MFA` off until coordinators enroll TOTP; `private.hook_custom_access_token` fails open for staff on lookup errors so admins/staff are never locked out by transient `profiles` issues.

---

## 5. Rollback Plan

- **Frontend Rollback:** Promote the previous known-good deployment in **Vercel → Deployments** (or revert merge on `main`).
- **Disable Scheduled Reminders:** Disable **Closing Team Reminders** workflow in GitHub Actions or unset `REMINDER_CRON_SECRET`.
- **Disable Auth Hooks (Emergency Auth Recovery):** Toggle off **Before User Created** / **Custom Access Token** in **Supabase Dashboard → Authentication → Hooks** if login/signup is disrupted.
- **Emergency Close Registration / Staff Lockdown Recovery:** Set `REGISTRATION_OPEN=false` or toggle `registration_open` / `signup_open` / `signin_open` in Admin Dashboard, or toggle `ENFORCE_COORDINATOR_MFA=false` if an unenrolled coordinator is locked out.
- **Edge Functions Rollback:** Redeploy the prior `main` commit's Edge Functions from a clean checkout of `main`.
- **Database Rollback:** Migrations are forward-only (`20261213000001`–`20261214000002`); never edit already-applied migrations or force-push history. Author a new forward migration (`20261214000003+`) or restore from the pre-deploy backup if schema/RPC changes must be undone.
