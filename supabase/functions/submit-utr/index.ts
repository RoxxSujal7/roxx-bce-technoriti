import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { fetchDbRegistrationOpen } from "../_shared/edge.ts";
import { sendTransactionalEmailNonBlocking } from "../_shared/email.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeSubmitUtrHandler } from "./handler.ts";

const SCREENSHOT_BUCKET = "payment-screenshots";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeSubmitUtrHandler({
    authLookup: createSupabaseAuthLookup(admin, { includeMfa: false }),
    rateLimiter: createDbRateLimiter(admin),
    checkRegistrationOpen: () => fetchDbRegistrationOpen(admin),
    submitUtrRpc: async (params) => {
      const { data, error } = await admin.rpc("submit_utr_tx", params);
      return { data, error };
    },
    submitMemberUtrRpc: async (params) => {
      const { data, error } = await admin.rpc("submit_member_utr_tx", params);
      return { data, error };
    },
    submitAccommodationUtrRpc: async (params) => {
      const { data, error } = await admin.rpc("submit_accommodation_utr_tx", params);
      return { data, error };
    },
    async prepareScreenshotUpload({ userId, targetType, targetId, ext }) {
      if (targetType === "member") {
        const { data: row, error } = await admin
          .from("registration_members")
          .select("id, user_id")
          .eq("id", targetId)
          .maybeSingle();
        if (error || !row) {
          return { ok: false, status: 404, code: "NOT_FOUND", message: "Team membership not found." };
        }
        if (row.user_id !== userId) {
          return { ok: false, status: 403, code: "FORBIDDEN", message: "You do not own this membership record." };
        }
      } else {
        const { data: row, error } = await admin
          .from("registrations")
          .select("id, user_id")
          .eq("id", targetId)
          .maybeSingle();
        if (error || !row) {
          return { ok: false, status: 404, code: "NOT_FOUND", message: "Registration not found." };
        }
        if (row.user_id !== userId) {
          return { ok: false, status: 403, code: "FORBIDDEN", message: "You do not own this registration." };
        }
      }

      const folder = targetType === "member" ? "member" : "reg";
      const path = `${userId}/${folder}/${targetId}/${crypto.randomUUID()}.${ext}`;
      const { data, error } = await admin.storage.from(SCREENSHOT_BUCKET).createSignedUploadUrl(path);
      if (error || !data) {
        return { ok: false, status: 500, code: "UPLOAD_PREP_FAILED", message: "Could not prepare screenshot upload." };
      }
      return {
        ok: true,
        path,
        token: data.token,
        signedUrl: data.signedUrl,
      };
    },
    attachScreenshotRpc: async (params) => {
      const { data, error } = await admin.rpc("attach_payment_screenshot_tx", params);
      return { data, error };
    },
    async createScreenshotSignedUrl(path: string) {
      const { data, error } = await admin.storage.from(SCREENSHOT_BUCKET).createSignedUrl(path, 3600);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    },
    sendEmail: (opts) => sendTransactionalEmailNonBlocking(admin, opts),
  });
  return handler(req);
});
