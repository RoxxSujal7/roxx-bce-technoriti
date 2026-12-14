import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeManageCompetitionsHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeManageCompetitionsHandler({
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    async listCatalog() {
      const [cRes, aRes, pRes, bRes] = await Promise.all([
        admin.from("competitions").select("*").order("num_id", { ascending: true }),
        admin.from("accommodation_plans").select("*"),
        admin.from("pricing_settings").select("*").eq("id", "default").maybeSingle(),
        admin.from("payment_settings").select("id, bank_name, account_number, ifsc_code, updated_at").eq("id", "default").maybeSingle(),
      ]);
      if (cRes.error || aRes.error || pRes.error || bRes.error) {
        return {
          competitions: [],
          accommodationPlans: [],
          pricingSettings: null,
          paymentSettings: null,
          error: cRes.error?.message ?? aRes.error?.message ?? pRes.error?.message ?? bRes.error?.message ?? "Failed",
        };
      }
      return {
        competitions: cRes.data ?? [],
        accommodationPlans: aRes.data ?? [],
        pricingSettings: pRes.data ?? {
          id: "default",
          first_team_fee_inr: 250,
          repeat_team_fee_inr: 100,
          registration_open: true,
          signup_open: true,
          signin_open: true,
          prizes_visible: false,
          registration_closes_at: null,
        },
        paymentSettings: bRes.data ?? { id: "default", bank_name: "", account_number: "", ifsc_code: "" },
        error: null,
      };
    },
    async updatePaymentSettings(bankName, accountNumber, ifscCode, actorId) {
      const { data, error } = await admin.rpc("admin_update_payment_settings_tx", {
        p_actor_id: actorId,
        p_bank_name: bankName,
        p_account_number: accountNumber,
        p_ifsc_code: ifscCode,
      });
      return error ? { data: null, error: error.message, audited: false } : { data, error: null, audited: true };
    },
    async updatePricingSettings(firstTeamFeeInr, repeatTeamFeeInr, actorId) {
      const { data, error } = await admin.rpc("admin_update_pricing_settings_tx", {
        p_actor_id: actorId,
        p_first_team_fee_inr: firstTeamFeeInr,
        p_repeat_team_fee_inr: repeatTeamFeeInr,
      });
      return error ? { data: null, error: error.message, audited: false } : { data, error: null, audited: true };
    },
    async updateRegistrationOpen(registrationOpen, actorId) {
      const { data, error } = await admin.rpc("admin_set_portal_gates_tx", {
        p_actor_id: actorId,
        p_registration_open: registrationOpen,
      });
      return error ? { data: null, error: error.message, audited: false } : { data, error: null, audited: true };
    },
    async updatePortalGates(gates, actorId) {
      const rpcParams: Record<string, unknown> = {
        p_actor_id: actorId,
        p_registration_open: gates.registration_open ?? null,
        p_signup_open: gates.signup_open ?? null,
        p_signin_open: gates.signin_open ?? null,
      };
      if (gates.prizes_visible !== undefined) {
        rpcParams.p_prizes_visible = gates.prizes_visible;
      }
      if (gates.registration_closes_at !== undefined) {
        if (gates.registration_closes_at === null) {
          rpcParams.p_clear_registration_closes_at = true;
        } else {
          rpcParams.p_registration_closes_at = gates.registration_closes_at;
        }
      }
      const { data, error } = await admin.rpc("admin_set_portal_gates_tx", rpcParams);
      return error ? { data: null, error: error.message, audited: false } : { data, error: null, audited: true };
    },
    async updateCompetition(id, updates, actorId) {
      const { data, error } = await admin.rpc("manage_competition_update_tx", {
        p_actor_id: actorId,
        p_competition_id: id,
        p_updates: updates,
      });
      return error ? { data: null, error: error.message, audited: false } : { data, error: null, audited: true };
    },
    async updateAccommodationPlan(id, updates, actorId) {
      const { data, error } = await admin.rpc("manage_accommodation_update_tx", {
        p_actor_id: actorId,
        p_plan_id: id,
        p_updates: updates,
      });
      return error ? { data: null, error: error.message, audited: false } : { data, error: null, audited: true };
    },
    async writeAuditLog(entry) {
      const { error } = await admin.from("audit_logs").insert(entry);
      if (error) {
        throw new Error(`Audit log append failed: ${error.message}`);
      }
    },
  });
  return handler(req);
});
