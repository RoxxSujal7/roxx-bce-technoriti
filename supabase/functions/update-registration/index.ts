import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { fetchDbRegistrationOpen } from "../_shared/edge.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeUpdateRegistrationHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeUpdateRegistrationHandler({
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    checkRegistrationOpen: () => fetchDbRegistrationOpen(admin),
    updateRegistrationRpc: async (params) => {
      const { data, error } = await admin.rpc("update_registration_tx", params);
      if (!error && data) {
        const keepIds = [
          String(params.p_primary_arena_id),
          ...(Array.isArray(params.p_additional_arena_ids) ? params.p_additional_arena_ids.map(String) : []),
        ].filter(Boolean);
        if (keepIds.length > 0) {
          await admin
            .from("registration_arenas")
            .delete()
            .eq("registration_id", String(params.p_registration_id))
            .not("competition_id", "in", `(${keepIds.join(",")})`);
        }
      }
      return { data, error };
    },
  });
  return handler(req);
});
