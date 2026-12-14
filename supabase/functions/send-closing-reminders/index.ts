import { sendTransactionalEmail } from "../_shared/email.ts";
import { createServiceClient, fetchAllBatched } from "../_shared/supabaseAdmin.ts";
import { makeSendClosingRemindersHandler, type ClosingReminderTeam } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();

  const handler = makeSendClosingRemindersHandler({
    getCronSecret: () => (Deno.env.get("REMINDER_CRON_SECRET") ?? "").trim(),
    getDailyCap: () => {
      const parsed = Number.parseInt((Deno.env.get("REMINDER_DAILY_CAP") ?? "").trim(), 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 50;
    },
    async getPortalSettings() {
      const { data, error } = await admin
        .from("pricing_settings")
        .select("registration_open, registration_closes_at")
        .eq("id", "default")
        .maybeSingle();
      if (error || !data) return null;
      return {
        registration_open: data.registration_open !== false,
        registration_closes_at:
          typeof data.registration_closes_at === "string" ? data.registration_closes_at : null,
      };
    },
    async acquireRunLock() {
      const { data, error } = await admin.rpc("check_and_increment_rate_limit", {
        p_bucket_key: "closing_reminders_run_lock",
        p_limit: 1,
        p_window_seconds: 210,
      });
      if (error || !data) {
        return false;
      }
      const row = Array.isArray(data) ? data[0] : data;
      return Boolean(row && typeof row === "object" && (row as { allowed?: unknown }).allowed);
    },
    async releaseRunLock() {
      await admin.from("rate_limits").delete().eq("bucket_key", "closing_reminders_run_lock");
    },
    async listTeamRegistrations() {
      const { data, error } = await fetchAllBatched<Record<string, unknown>>((from, to) =>
        admin
          .from("registrations")
          .select(`
            id,
            pass_code,
            team_name,
            team_size,
            status,
            created_at,
            user_id,
            full_name,
            members:registration_members(full_name, payment_status, utr_number)
          `)
          .gt("team_size", 1)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );

      if (error) {
        return { teams: [], error: error.message };
      }

      const rows = data ?? [];
      const userIds = Array.from(
        new Set(rows.map((r) => String(r.user_id ?? "").trim()).filter(Boolean)),
      );

      const emailByUserId = new Map<string, { email: string; fullName: string }>();
      for (let i = 0; i < userIds.length; i += 200) {
        const chunk = userIds.slice(i, i + 200);
        const { data: profs, error: profErr } = await admin
          .from("profiles")
          .select("id, email, full_name")
          .eq("is_active", true)
          .in("id", chunk);
        if (profErr) {
          return { teams: [], error: profErr.message };
        }
        for (const p of (profs ?? []) as Record<string, unknown>[]) {
          emailByUserId.set(String(p.id), {
            email: String(p.email ?? "").trim().toLowerCase(),
            fullName: String(p.full_name ?? "").trim(),
          });
        }
      }

      const teams: ClosingReminderTeam[] = rows.map((r) => {
        const owner = emailByUserId.get(String(r.user_id ?? ""));
        const membersRaw = Array.isArray(r.members) ? (r.members as Record<string, unknown>[]) : [];
        return {
          id: String(r.id),
          pass_code: String(r.pass_code ?? ""),
          team_name: String(r.team_name ?? ""),
          team_size: Number(r.team_size ?? 1),
          status: String(r.status ?? ""),
          created_at: String(r.created_at ?? ""),
          leader_email: owner?.email ?? "",
          leader_name: owner?.fullName || String(r.full_name ?? "Team Leader"),
          members: membersRaw.map((m) => ({
            full_name: String(m.full_name ?? ""),
            payment_status: String(m.payment_status ?? ""),
            utr_number: m.utr_number == null ? null : String(m.utr_number),
          })),
        };
      });

      return { teams, error: null };
    },
    async getSentTodayCount(sinceIso: string) {
      const { count, error } = await admin
        .from("email_notifications")
        .select("id", { count: "exact", head: true })
        .eq("event_type", "CLOSING_REMINDER")
        .eq("status", "SENT")
        .gte("updated_at", sinceIso);
      if (error) {
        return { count: 0, error: error.message };
      }
      return { count: count ?? 0, error: null };
    },
    async getSentIdempotencyKeys(keys: string[]) {
      const sentKeys = new Set<string>();
      for (let i = 0; i < keys.length; i += 200) {
        const chunk = keys.slice(i, i + 200);
        const { data, error } = await admin
          .from("email_notifications")
          .select("idempotency_key")
          .eq("status", "SENT")
          .in("idempotency_key", chunk);
        if (error) {
          return { sentKeys, error: error.message };
        }
        for (const row of (data ?? []) as { idempotency_key?: unknown }[]) {
          if (typeof row.idempotency_key === "string") {
            sentKeys.add(row.idempotency_key);
          }
        }
      }
      return { sentKeys, error: null };
    },
    sendEmail: (opts) => sendTransactionalEmail(admin, opts),
  });

  return handler(req);
});
