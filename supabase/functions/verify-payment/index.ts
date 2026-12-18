import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { sendTransactionalEmail } from "../_shared/email.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeVerifyPaymentHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeVerifyPaymentHandler({
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    verifyPaymentRpc: async (params) => {
      const { data, error } = await admin.rpc("verify_payment_tx", params);
      return { data, error };
    },
    verifyMemberPaymentRpc: async (params) => {
      const { data, error } = await admin.rpc("verify_member_payment_tx", params);
      return { data, error };
    },
    verifyAccommodationPaymentRpc: async (params) => {
      const { data, error } = await admin.rpc("verify_accommodation_payment_tx", params);
      return { data, error };
    },
    releaseUtrRpc: async (params) => {
      const { data, error } = await admin.rpc("admin_release_utr_tx", params);
      return { data, error };
    },
    async fetchPaymentOwnerContext(registrationId: string) {
      const { data, error } = await admin
        .from("registrations")
        .select("pass_code, full_name, profile:profiles!registrations_user_id_fkey(email)")
        .eq("id", registrationId)
        .maybeSingle();
      if (error || !data) {
        if (error) {
          console.error(JSON.stringify({ ts: new Date().toISOString(), event: "verify_payment_owner_context_failed", code: error.code }));
        }
        return null;
      }
      // deno-lint-ignore no-explicit-any
      const profile = (data as any).profile;
      return {
        pass_code: String(data.pass_code),
        full_name: String(data.full_name),
        email: String(profile?.email ?? ""),
      };
    },
    async fetchMemberOwnerContext(memberId: string) {
      const { data, error } = await admin
        .from("registration_members")
        .select("id, registration_id, full_name, profile:profiles!registration_members_user_id_fkey(email), registration:registrations(pass_code)")
        .eq("id", memberId)
        .maybeSingle();
      if (error || !data) {
        if (error) {
          console.error(JSON.stringify({ ts: new Date().toISOString(), event: "verify_member_owner_context_failed", code: error.code }));
        }
        return null;
      }
      // deno-lint-ignore no-explicit-any
      const profile = (data as any).profile;
      // deno-lint-ignore no-explicit-any
      const reg = (data as any).registration;
      return {
        registration_id: String(data.registration_id),
        pass_code: String(reg?.pass_code ?? ""),
        full_name: String(data.full_name || "Delegate"),
        email: String(profile?.email ?? ""),
      };
    },
    sendEmail: (opts) => sendTransactionalEmail(admin, opts),
  });
  return handler(req);
});
