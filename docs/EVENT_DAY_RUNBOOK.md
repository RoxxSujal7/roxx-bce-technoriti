# Event-Day Check-In Runbook (TECHNORITI '27)

## (a) Before Opening Checklist

- [ ] **Supabase MCP:** Switch MCP back to **read-only** mode.
- [ ] **`ALLOWED_ORIGINS`:** Set Edge Function secret to production origin(s) only (no `localhost` / `127.0.0.1`):
  `https://technoritibce.in,https://www.technoritibce.in` (comma-separated with any fallback Vercel deployment domain if needed).
- [ ] **SMTP Provider:** Confirm custom SMTP is configured and active in Supabase Auth so confirmation/OTP emails deliver reliably.
- [ ] **Rate Limits:** Confirm `verify-pass` rate limiting (`120` requests / `60s` per staff user) is working and no test bursts are pending.
- [ ] **Admin MFA:** Confirm every gate admin and `super_admin` has enrolled and verified TOTP MFA (`AAL2`).
- [ ] **Test Accounts Removed:** Remove any temporary test staff/participant accounts before gates open.
- [ ] **`public.pass_checkins` Empty:** Confirm `SELECT COUNT(*) FROM public.pass_checkins;` returns `0`.

---

## (b) Gate Staff Steps

1. Sign in at **`/admin-login`** and complete your **MFA** code prompt.
2. Open **`/staff`** (bookmark this on your gate phone).
3. Tap **Scan QR** and point the rear camera at the participant's entry pass QR.
4. For each person listed (team leader and team members), tap **Check in** next to the matching checkpoint (`Gate Entry`, `Mess · Day N`, `Hostel · Day N`, or competition).
5. **What the colours mean:**
   - **Green (`VALID`):** Eligible — tap **Check in** to record entry.
   - **Amber (`ALREADY CHECKED IN`):** Already scanned here earlier (shows timestamp and staff name). Do not allow duplicate entry unless verified.
   - **Red (`NOT VERIFIED / NOT ALLOWED`):** Payment or stay payment is not verified yet — direct the participant to the verification/registration desk.
6. **Manual Pass ID:** If needed, type or paste the Pass ID (`TR27-XXXXXXXXXX`) into the **Manual Pass ID** box and tap **Lookup**.
7. **If the camera is blocked or the QR is an old plain-text QR:**
   - Camera denied: Allow camera permission in browser settings, or read the printed Pass ID (`TR27-...`) and use **Manual Pass ID**.
   - Old plain-text QR: If the camera doesn't auto-open `/verify/TR27-...`, enter the `TR27-XXXXXXXXXX` code manually in **Manual Pass ID**.

---

## (c) Coordinator Steps

1. Sign in at **`/admin-login`** and open **`/staff`** (or **`/staff/list`** for your competition roster).
2. Coordinators only see competitions assigned to them in `coordinator_assignments` — no Gate, Mess, Hostel, or other competition data is shown.
3. **What `"Pass not found."` means:** Either the `TR27-...` code does not exist, or that registration is **not registered for your assigned competition**. Ask the participant to check their pass arenas or visit the main help desk.

---

## (d) Common Problems & Fixes

- **Code / OTP email not arriving:**
  - Ask the user to check **Spam / Junk**.
  - Wait **60 seconds** and tap **Resend**.
  - Check **Supabase Dashboard → Logs → Auth** for SMTP or rate-limit errors.
- **`"Failed to look up pass"`:**
  - Check **Supabase Dashboard → Edge Functions → `verify-pass` → Logs** (also verify the user has internet and `ALLOWED_ORIGINS` matches the live site URL).
- **`"Staff only"` shown to a staff member:**
  - Either their `profiles.role` is not `admin`, `super_admin`, or `coordinator` (`is_active = true`), or their session expired — sign in again at `/admin-login`.
- **Double scan:**
  - Shows amber **`ALREADY CHECKED IN`** with the original check-in time and staff member name. No duplicate row is inserted.

---

## (e) Organizer Read-Only SQL Snippets

```sql
-- 1. Count of check-ins per checkpoint (and day)
SELECT
  checkpoint,
  COALESCE(day_label, '-') AS day_label,
  COUNT(*) AS total_checkins
FROM public.pass_checkins
GROUP BY checkpoint, COALESCE(day_label, '-')
ORDER BY checkpoint, day_label;

-- 2. Registrations still in PENDING_PAYMENT
SELECT
  id,
  pass_code,
  full_name,
  college,
  team_name,
  team_size,
  created_at
FROM public.registrations
WHERE status = 'PENDING_PAYMENT'
ORDER BY created_at DESC;
```

---

## (f) After the Event

- **Migration history sync (if needed):** Migrations `20261209000001_pass_checkins` and `20261209000002_pass_checkins_competition` were applied directly / via MCP (`20261209063839`). Run `supabase migration list` and, if CLI history differs from repo timestamps, use `supabase migration repair --status applied <version>` before running future `supabase db push` commands.
- **Test data cleanup:** Delete any remaining test check-in rows (`DELETE FROM public.pass_checkins WHERE ...`) and test accounts once the event concludes.
