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
  });
  return handler(req);
});
