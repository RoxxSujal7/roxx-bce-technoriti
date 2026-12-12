import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient, createSignedUrlMap } from "../_shared/supabaseAdmin.ts";
import { makeGetMyRegistrationsHandler } from "./handler.ts";

const SCREENSHOT_BUCKET = "payment-screenshots";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeGetMyRegistrationsHandler({
    authLookup: createSupabaseAuthLookup(admin, { includeMfa: false }),
    rateLimiter: createDbRateLimiter(admin),
    async fetchUserDashboard(userId: string) {
      const [profileRes, regRes, memberRes, coordRes, pricingRes, paymentRes] = await Promise.all([
        admin
          .from("profiles")
          .select("id, email, full_name, roll_number, phone, college, branch, year_of_study, tshirt_size, role, is_active, has_paid_first_pass, first_pass_verified_at, created_at")
          .eq("id", userId)
          .single(),
        admin
          .from("registrations")
          .select(`
            *,
            primary_competition:competitions!registrations_primary_arena_id_fkey(id, title, category, venue, event_date, event_time, fee_type, fee_inr),
            accommodation_plan:accommodation_plans(id, name, price_per_person_inr),
            arenas:registration_arenas(competition_id, is_primary, fee_snapshot_inr, team_name, team_size, competition:competitions(id, title, fee_type, fee_inr, min_team_size, max_team_size)),
            members:registration_members(id, user_id, full_name, roll_number, fee_inr, event_fee_snapshot_inr, accommodation_id, accommodation_days, accommodation_fee_snapshot_inr, payment_status, wants_mess, wants_stay, accommodation_fee_inr, accommodation_payment_status, accommodation_utr_number, accommodation_rejection_reason, accommodation_submitted_at, accommodation_verified_at, joined_at),
            payments(id, utr_number, amount_inr, status, rejection_reason, submitted_at, verified_at, screenshot_path)
          `)
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .order("submitted_at", { referencedTable: "payments", ascending: false }),
        admin
          .from("registration_members")
          .select(`
            id, fee_inr, event_fee_snapshot_inr, accommodation_id, accommodation_days, accommodation_fee_snapshot_inr,
            accommodation_plan:accommodation_plans(id, name, price_per_person_inr),
            payment_status, utr_number, rejection_reason, submitted_at, verified_at, joined_at, screenshot_path,
            wants_mess, wants_stay, accommodation_fee_inr, accommodation_payment_status, accommodation_utr_number, accommodation_rejection_reason, accommodation_submitted_at, accommodation_verified_at, accommodation_screenshot_path,
            registration:registrations(
              id, pass_code, team_name, full_name, primary_arena_id, team_size, accommodation_id, accommodation_days, accommodation_payment_mode, leader_wants_mess, leader_wants_stay, leader_accommodation_fee_inr, leader_accommodation_payment_status, computed_total_inr, status, created_at,
              primary_competition:competitions!registrations_primary_arena_id_fkey(id, title, category, venue, event_date, event_time, fee_type, fee_inr),
              arenas:registration_arenas(competition_id, is_primary, fee_snapshot_inr, team_name, team_size, competition:competitions(id, title, fee_type, fee_inr, min_team_size, max_team_size)),
              members:registration_members(id, user_id, full_name, roll_number, fee_inr, event_fee_snapshot_inr, accommodation_id, accommodation_days, accommodation_fee_snapshot_inr, payment_status, wants_mess, wants_stay, accommodation_fee_inr, accommodation_payment_status, joined_at)
            )
          `)
          .eq("user_id", userId)
          .order("joined_at", { ascending: false }),
        admin
          .from("coordinator_assignments")
          .select("id, competition_id, competition:competitions(id, title)")
          .eq("coordinator_id", userId),
        admin
          .from("pricing_settings")
          .select("*")
          .eq("id", "default")
          .maybeSingle(),
        admin
          .from("payment_settings")
          .select("id, bank_name, account_number, ifsc_code, updated_at")
          .eq("id", "default")
          .maybeSingle(),
      ]);

      if (profileRes.error || regRes.error || memberRes.error || coordRes.error) {
        return {
          profile: null,
          registrations: [],
          joinedRegistrations: [],
          coordinatorAssignments: [],
          pricingSettings: null,
          error:
            profileRes.error?.message ??
            regRes.error?.message ??
            memberRes.error?.message ??
            coordRes.error?.message ??
            "Query failed",
        };
      }

      const rawRegs = (regRes.data ?? []) as Record<string, unknown>[];
      const rawMembers = (memberRes.data ?? []) as Record<string, unknown>[];

      // Batch sign private screenshot URLs for owner preview
      const shotPaths = new Set<string>();
      for (const r of rawRegs) {
        if (typeof r.pending_screenshot_path === "string" && r.pending_screenshot_path) {
          shotPaths.add(r.pending_screenshot_path);
        }
        if (typeof r.leader_accommodation_screenshot_path === "string" && r.leader_accommodation_screenshot_path) {
          shotPaths.add(r.leader_accommodation_screenshot_path);
        }
        const pays = Array.isArray(r.payments) ? (r.payments as Record<string, unknown>[]) : [];
        for (const p of pays) {
          if (typeof p.screenshot_path === "string" && p.screenshot_path) {
            shotPaths.add(p.screenshot_path);
          }
        }
      }
      for (const m of rawMembers) {
        if (typeof m.screenshot_path === "string" && m.screenshot_path) {
          shotPaths.add(m.screenshot_path);
        }
        if (typeof m.accommodation_screenshot_path === "string" && m.accommodation_screenshot_path) {
          shotPaths.add(m.accommodation_screenshot_path);
        }
      }

      const signedUrlMap = await createSignedUrlMap(admin, SCREENSHOT_BUCKET, shotPaths);

      const registrations = rawRegs.map((r) => {
        const pendingPath = typeof r.pending_screenshot_path === "string" ? r.pending_screenshot_path : null;
        const leaderAccomPath = typeof r.leader_accommodation_screenshot_path === "string"
          ? r.leader_accommodation_screenshot_path
          : null;
        const pays = Array.isArray(r.payments)
          ? (r.payments as Record<string, unknown>[]).map((p) => {
              const sPath = typeof p.screenshot_path === "string" ? p.screenshot_path : null;
              return {
                ...p,
                screenshot_url: sPath ? (signedUrlMap.get(sPath) ?? null) : null,
              };
            })
          : [];
        return {
          ...r,
          pending_screenshot_url: pendingPath ? (signedUrlMap.get(pendingPath) ?? null) : null,
          leader_accommodation_screenshot_url: leaderAccomPath ? (signedUrlMap.get(leaderAccomPath) ?? null) : null,
          payments: pays,
        };
      });

      const joinedRegistrations = rawMembers
        .map((row: Record<string, unknown>) => {
          const reg = row.registration as Record<string, unknown> | null;
          const mPath = typeof row.screenshot_path === "string" ? row.screenshot_path : null;
          const mAccomPath = typeof row.accommodation_screenshot_path === "string"
            ? row.accommodation_screenshot_path
            : null;
          return reg
            ? {
                ...reg,
                member_id: row.id,
                member_fee_inr: row.fee_inr,
                member_event_fee_inr: row.event_fee_snapshot_inr,
                member_accommodation_id: row.accommodation_id ?? "none",
                member_accommodation_days: row.accommodation_days ?? 1,
                member_accommodation_fee_inr: row.accommodation_fee_snapshot_inr ?? 0,
                member_accommodation_plan: row.accommodation_plan ?? null,
                member_wants_mess: Boolean(row.wants_mess),
                member_wants_stay: Boolean(row.wants_stay),
                member_accom_fee_inr: row.accommodation_fee_inr ?? row.accommodation_fee_snapshot_inr ?? 0,
                member_accommodation_payment_status: row.accommodation_payment_status ?? "not_required",
                member_accommodation_utr_number: row.accommodation_utr_number ?? null,
                member_accommodation_rejection_reason: row.accommodation_rejection_reason ?? null,
                member_accommodation_submitted_at: row.accommodation_submitted_at ?? null,
                member_accommodation_verified_at: row.accommodation_verified_at ?? null,
                member_accommodation_screenshot_path: mAccomPath,
                member_accommodation_screenshot_url: mAccomPath ? (signedUrlMap.get(mAccomPath) ?? null) : null,
                member_payment_status: row.payment_status,
                member_utr_number: row.utr_number,
                member_rejection_reason: row.rejection_reason,
                member_submitted_at: row.submitted_at,
                member_verified_at: row.verified_at,
                member_screenshot_path: mPath,
                member_screenshot_url: mPath ? (signedUrlMap.get(mPath) ?? null) : null,
                joined_at: row.joined_at,
              }
            : null;
        })
        .filter(Boolean) as Record<string, unknown>[];

      return {
        profile: profileRes.data,
        registrations,
        joinedRegistrations,
        coordinatorAssignments: coordRes.data ?? [],
        pricingSettings: pricingRes.data ?? { id: "default", first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
        paymentSettings: paymentRes.data ?? { id: "default", bank_name: "", account_number: "", ifsc_code: "" },
        error: null,
      };
    },
  });
  return handler(req);
});
