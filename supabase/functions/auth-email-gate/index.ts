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
    async checkAuthGates() {
      const { data, error } = await admin
        .from("pricing_settings")
        .select("signup_open, signin_open")
        .eq("id", "default")
        .maybeSingle();
      if (error || !data) return null;
      return {
        signup_open: data.signup_open !== false,
        signin_open: data.signin_open !== false,
      };
    },
    async lookupUserRoleByEmail(email: string) {
      const { data, error } = await admin
        .from("profiles")
        .select("role")
        .eq("email", email.trim().toLowerCase())
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      return typeof data.role === "string" ? data.role : null;
    },
  });
  return handler(req);
});
