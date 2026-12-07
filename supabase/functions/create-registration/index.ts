import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { fetchDbRegistrationOpen } from "../_shared/edge.ts";
import { sendTransactionalEmailNonBlocking } from "../_shared/email.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeCreateRegistrationHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeCreateRegistrationHandler({
    authLookup: createSupabaseAuthLookup(admin, { includeMfa: false }),
    rateLimiter: createDbRateLimiter(admin),
    checkRegistrationOpen: () => fetchDbRegistrationOpen(admin),
    createRegistrationRpc: async (params) => {
      const { data, error } = await admin.rpc("create_registration_tx", params);
      return { data, error };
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
    sendEmail: (opts) => sendTransactionalEmailNonBlocking(admin, opts),
  });
  return handler(req);
});
