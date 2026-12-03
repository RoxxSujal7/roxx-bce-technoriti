import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeJoinRegistrationHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeJoinRegistrationHandler({
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    joinByCodeRpc: async (params) => {
      const { data, error } = await admin.rpc("join_registration_by_code_tx", params);
      return { data, error };
    },
  });
  return handler(req);
});
