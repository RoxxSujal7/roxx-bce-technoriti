import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeGetMyRegistrationsHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeGetMyRegistrationsHandler({
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    async fetchUserDashboard(userId: string) {
      const [profileRes, regRes, memberRes, coordRes, pricingRes] = await Promise.all([
        admin
          .from("profiles")
          .select("id, email, full_name, roll_number, phone, college, branch, role, is_active, has_paid_first_pass, first_pass_verified_at, created_at")
          .eq("id", userId)
          .single(),
        admin
          .from("registrations")
          .select(`
            *,
            primary_competition:competitions!registrations_primary_arena_id_fkey(id, title, category, venue, event_date, event_time, fee_type, fee_inr),
            accommodation_plan:accommodation_plans(id, name, price_per_person_inr),
            arenas:registration_arenas(competition_id, is_primary, fee_snapshot_inr, competition:competitions(id, title, fee_type, fee_inr)),
            members:registration_members(id, user_id, full_name, roll_number, fee_inr, payment_status, joined_at),
            payments(id, utr_number, amount_inr, status, rejection_reason, submitted_at, verified_at)
          `)
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .order("submitted_at", { referencedTable: "payments", ascending: false }),
        admin
          .from("registration_members")
          .select(`
            id, fee_inr, payment_status, utr_number, rejection_reason, submitted_at, verified_at, joined_at,
            registration:registrations(
              id, pass_code, team_name, full_name, primary_arena_id, team_size, accommodation_id, computed_total_inr, status, created_at,
              primary_competition:competitions!registrations_primary_arena_id_fkey(id, title, category, venue, event_date, event_time, fee_type, fee_inr),
              arenas:registration_arenas(competition_id, is_primary, fee_snapshot_inr, competition:competitions(id, title, fee_type, fee_inr)),
              members:registration_members(id, user_id, full_name, roll_number, fee_inr, payment_status, joined_at)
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
          .select("id, first_team_fee_inr, repeat_team_fee_inr, updated_at")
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

      const joinedRegistrations = (memberRes.data ?? [])
        .map((row: Record<string, unknown>) => {
          const reg = row.registration as Record<string, unknown> | null;
          return reg
            ? {
                ...reg,
                member_id: row.id,
                member_fee_inr: row.fee_inr,
                member_payment_status: row.payment_status,
                member_utr_number: row.utr_number,
                member_rejection_reason: row.rejection_reason,
                member_submitted_at: row.submitted_at,
                member_verified_at: row.verified_at,
                joined_at: row.joined_at,
              }
            : null;
        })
        .filter(Boolean) as Record<string, unknown>[];

      return {
        profile: profileRes.data,
        registrations: regRes.data ?? [],
        joinedRegistrations,
        coordinatorAssignments: coordRes.data ?? [],
        pricingSettings: pricingRes.data ?? { id: "default", first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
        error: null,
      };
    },
  });
  return handler(req);
});
