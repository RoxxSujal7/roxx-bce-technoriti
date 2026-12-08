import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { fetchDbRegistrationOpen } from "../_shared/edge.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeJoinRegistrationHandler } from "./handler.ts";

const SCREENSHOT_BUCKET = "payment-screenshots";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeJoinRegistrationHandler({
    authLookup: createSupabaseAuthLookup(admin, { includeMfa: false }),
    rateLimiter: createDbRateLimiter(admin),
    checkRegistrationOpen: () => fetchDbRegistrationOpen(admin),
    previewByCodeRpc: async (params) => {
      const { data, error } = await admin.rpc("preview_registration_by_code", params);
      return { data, error };
    },
    joinByCodeRpc: async (params) => {
      const { data, error } = await admin.rpc("join_registration_by_code_tx", params);
      return { data, error };
    },
    updateMemberStayRpc: async (params) => {
      const { data, error } = await admin.rpc("update_member_accommodation_tx", params);
      return { data, error };
    },
    updateMemberAccommodationRpc: async (params) => {
      const { data, error } = await admin.rpc("update_member_accommodation_tx", params);
      return { data, error };
    },
    getAccommodationPlans: async () => {
      const { data, error } = await admin
        .from("accommodation_plans")
        .select("id, name, description, price_per_person_inr, is_active")
        .eq("is_active", true)
        .order("price_per_person_inr", { ascending: true });
      if (error || !data) return [];
      return data;
    },
    removeTeamMemberRpc: async (params) => {
      const { data, error } = await admin.rpc("remove_team_member_tx", params);
      return { data, error };
    },
    removeScreenshot: async (path) => {
      await admin.storage.from(SCREENSHOT_BUCKET).remove([path]).catch(() => {});
    },
    getPaymentSettings: async () => {
      const { data, error } = await admin
        .from("payment_settings")
        .select("id, bank_name, account_number, ifsc_code")
        .eq("id", "default")
        .maybeSingle();
      if (error || !data) return null;
      return data;
    },
    getRegistrationSummary: async (registrationId) => {
      const { data, error } = await admin
        .from("registrations")
        .select("id, pass_code, team_name, full_name, primary_arena_id, accommodation_id, accommodation_payment_mode, primary_competition:competitions!registrations_primary_arena_id_fkey(id, title)")
        .eq("id", registrationId)
        .maybeSingle();
      if (error || !data) return null;
      return data;
    },
  });
  return handler(req);
});
