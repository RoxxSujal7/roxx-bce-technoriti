import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeAuthEmailGateHandler } from "./handler.ts";

Deno.serve((req) => {
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim();
  const supabaseAnonKey = (Deno.env.get("SUPABASE_ANON_KEY") ?? req.headers.get("apikey") ?? "").trim();
  const admin = createServiceClient();

  const handler = makeAuthEmailGateHandler({
    rateLimiter: createDbRateLimiter(admin),
    supabaseUrl,
    supabaseAnonKey,
    async lookupEmailProviders(email: string) {
      const { data, error } = await admin.rpc("get_auth_email_providers", { p_email: email });
      if (error || !data || typeof data !== "object") {
        return { found: false, hasPassword: false, providers: [] };
      }
      const rec = data as Record<string, unknown>;
      const providers = Array.isArray(rec.providers)
        ? rec.providers.map((p) => String(p).toLowerCase())
        : [];
      return {
        found: Boolean(rec.found),
        confirmed: typeof rec.confirmed === "boolean" ? rec.confirmed : true,
        hasPassword: Boolean(rec.has_password),
        providers,
      };
    },
  });
  return handler(req);
});
