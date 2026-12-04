import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { createManageAdminsDeps } from "./deps.ts";
import { makeManageAdminsHandler } from "./handler.ts";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeManageAdminsHandler(createManageAdminsDeps(admin));
  return handler(req);
});
