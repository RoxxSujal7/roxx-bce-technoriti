import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeDeviceInitHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeDeviceInitHandler({
    rateLimiter: createDbRateLimiter(admin),
  });
  return handler(req);
});
