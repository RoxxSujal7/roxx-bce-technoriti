import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeVerifyPassHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeVerifyPassHandler({
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    async getCoordinatorCompetitions(coordinatorId) {
      const { data, error } = await admin
        .from("coordinator_assignments")
        .select("competition_id")
        .eq("coordinator_id", coordinatorId);
      if (error) {
        throw new Error("ASSIGNMENTS_ERR");
      }
      return (data ?? []).map((r: { competition_id: unknown }) => String(r.competition_id));
    },
    async fetchVerifiedRegistrationsBatch(offset, limit) {
      const { data, error } = await admin
        .from("registrations")
        .select(
          "id, pass_code, full_name, college, team_name, team_size, status, accommodation_id, accommodation_days, accommodation_payment_mode, leader_accommodation_payment_status, primary_arena_id, primary_competition:competitions!registrations_primary_arena_id_fkey(id, title), arenas:registration_arenas(competition_id, is_primary, competition:competitions(id, title)), members:registration_members(id, full_name, payment_status, accommodation_id, accommodation_days, accommodation_payment_status)",
        )
        .eq("status", "VERIFIED")
        .order("id", { ascending: true })
        .range(offset, offset + limit - 1);
      return {
        rows: Array.isArray(data) ? (data as Record<string, unknown>[]) : [],
        error: Boolean(error),
      };
    },
    async fetchPassCheckinsBatch({ checkpoint, dayLabel, competitionId, offset, limit }) {
      let checkinsQuery = admin
        .from("pass_checkins")
        .select(
          "id, registration_id, registration_member_id, pass_code, checkpoint, day_label, competition_id, checked_in_at, staff:profiles!pass_checkins_checked_in_by_fkey(full_name)",
        )
        .eq("checkpoint", checkpoint)
        .order("id", { ascending: true })
        .range(offset, offset + limit - 1);

      if (dayLabel) checkinsQuery = checkinsQuery.eq("day_label", dayLabel);
      if (competitionId) checkinsQuery = checkinsQuery.eq("competition_id", competitionId);

      const { data, error } = await checkinsQuery;
      return {
        rows: Array.isArray(data) ? (data as Record<string, unknown>[]) : [],
        error: Boolean(error),
      };
    },
    async lookupRegistrationByPassCode(passCode) {
      const { data, error } = await admin
        .from("registrations")
        .select(
          "id, pass_code, full_name, roll_number, college, team_name, team_size, status, accommodation_id, accommodation_days, accommodation_payment_mode, leader_accommodation_payment_status, primary_arena_id, primary_competition:competitions!registrations_primary_arena_id_fkey(id, title), accommodation_plan:accommodation_plans!registrations_accommodation_id_fkey(id, name), arenas:registration_arenas(competition_id, is_primary, competition:competitions(id, title))",
        )
        .eq("pass_code", passCode)
        .maybeSingle();
      return {
        data: (data as Record<string, unknown> | null) ?? null,
        error: Boolean(error),
      };
    },
    async fetchRegistrationMembers(registrationId) {
      const { data, error } = await admin
        .from("registration_members")
        .select("id, full_name, roll_number, payment_status, accommodation_id, accommodation_days, accommodation_payment_status, joined_at")
        .eq("registration_id", registrationId)
        .order("joined_at", { ascending: true });
      return {
        rows: Array.isArray(data) ? (data as Record<string, unknown>[]) : [],
        error: Boolean(error),
      };
    },
    async fetchRegistrationCheckins(registrationId) {
      const { data, error } = await admin
        .from("pass_checkins")
        .select(
          "id, registration_member_id, checkpoint, day_label, competition_id, checked_in_at, staff:profiles!pass_checkins_checked_in_by_fkey(full_name)",
        )
        .eq("registration_id", registrationId)
        .order("checked_in_at", { ascending: false });
      return {
        rows: Array.isArray(data) ? (data as Record<string, unknown>[]) : [],
        error: Boolean(error),
      };
    },
    async insertPassCheckin(row) {
      const { data, error } = await admin
        .from("pass_checkins")
        .insert(row)
        .select(
          "id, registration_member_id, checkpoint, day_label, competition_id, checked_in_at, staff:profiles!pass_checkins_checked_in_by_fkey(full_name)",
        )
        .single();
      return {
        data: (data as Record<string, unknown> | null) ?? null,
        conflict: error?.code === "23505",
        error: Boolean(error),
      };
    },
    async findExistingPassCheckin({ registrationId, memberId, checkpoint, dayLabel, competitionId }) {
      let existingQuery = admin
        .from("pass_checkins")
        .select("id, registration_member_id, checkpoint, day_label, competition_id, checked_in_at")
        .eq("registration_id", registrationId)
        .eq("checkpoint", checkpoint)
        .order("checked_in_at", { ascending: false })
        .limit(1);
      existingQuery = memberId ? existingQuery.eq("registration_member_id", memberId) : existingQuery.is("registration_member_id", null);
      existingQuery = dayLabel ? existingQuery.eq("day_label", dayLabel) : existingQuery.is("day_label", null);
      existingQuery = competitionId ? existingQuery.eq("competition_id", competitionId) : existingQuery.is("competition_id", null);
      const { data } = await existingQuery.maybeSingle();
      return {
        checked_in_at: data?.checked_in_at ? String(data.checked_in_at) : null,
      };
    },
  });
  return handler(req);
});
