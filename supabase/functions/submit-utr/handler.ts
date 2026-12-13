import { authenticateRequest, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler, requireDbRegistrationOpen } from "../_shared/edge.ts";
import { sendTransactionalEmail, escapeHtml, type EmailOutcome } from "../_shared/email.ts";
import { errorResponse, jsonResponse, logSecurityEvent, parseJsonBody } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";
import { cleanUtr12, isValidUuid, parseStrictInt } from "../_shared/validation.ts";

export interface SubmitUtrDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  isRegistrationOpen?(): boolean;
  checkRegistrationOpen?(): Promise<boolean | null>;
  submitUtrRpc(params: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }>;
  submitMemberUtrRpc?(params: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }>;
  submitAccommodationUtrRpc?(params: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }>;
  prepareScreenshotUpload?(params: {
    userId: string;
    targetType: "registration" | "member";
    targetId: string;
    ext: string;
  }): Promise<
    | { ok: true; path: string; token: string; signedUrl: string }
    | { ok: false; status: number; code: string; message: string }
  >;
  attachScreenshotRpc?(params: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }>;
  createScreenshotSignedUrl?(path: string): Promise<string | null>;
  sendEmail(opts: Parameters<typeof sendTransactionalEmail>[1]): Promise<EmailOutcome>;
}

const FORBIDDEN_FIELDS = [
  "status",
  "payment_status",
  "amount_inr",
  "fee_inr",
  "verified_by",
  "verified_at",
  "user_id",
  "accommodation_fee_inr",
  "accommodation_payment_status",
  "leader_accommodation_fee_inr",
  "leader_accommodation_payment_status",
];
const MAX_SCREENSHOT_BYTES = 2_097_152; // 2 MB
const MIME_TO_EXT: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
};

function cleanScreenshotPath(value: unknown, userId: string): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes("..") || !trimmed.startsWith(`${userId}/`)) {
    return null;
  }
  return /^[0-9a-fA-F-]+\/(reg|member)\/[0-9a-fA-F-]+\/[0-9a-zA-Z._-]+\.(webp|jpg|jpeg|png)$/.test(trimmed)
    ? trimmed
    : null;
}

export function makeSubmitUtrHandler(deps: SubmitUtrDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["POST"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const [rateLimited, closedRes] = await Promise.all([
      enforceRateLimit(
        deps.rateLimiter,
        `submit_utr:${actor.id}`,
        20,
        300,
        corsHeaders,
      ),
      requireDbRegistrationOpen(
        corsHeaders,
        deps.checkRegistrationOpen,
        deps.isRegistrationOpen,
      ),
    ]);
    if (rateLimited) return rateLimited;
    if (closedRes) return closedRes;

    const parsed = await parseJsonBody<Record<string, unknown>>(req);
    if (!parsed.ok) {
      return errorResponse(parsed.status, "INVALID_JSON", parsed.message, corsHeaders);
    }
    const body = parsed.data;

    for (const forbidden of FORBIDDEN_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body, forbidden)) {
        return errorResponse(400, "FORBIDDEN_FIELDS", `Field '${forbidden}' cannot be set by client.`, corsHeaders);
      }
    }

    const action = typeof body.action === "string" ? body.action.trim() : "";

    if (action === "prepare_upload") {
      if (!deps.prepareScreenshotUpload) {
        return errorResponse(500, "UNCONFIGURED", "Screenshot upload is not configured.", corsHeaders);
      }
      const targetType = body.target_type === "member" ? "member" : body.target_type === "registration" ? "registration" : null;
      const targetId = isValidUuid(body.target_id) ? body.target_id.trim() : null;
      const mimeType = typeof body.mime_type === "string" ? body.mime_type.trim().toLowerCase() : "";
      const ext = MIME_TO_EXT[mimeType] ?? null;
      const sizeBytes = parseStrictInt(body.size_bytes, 1, MAX_SCREENSHOT_BYTES);

      if (!targetType || !targetId) {
        return errorResponse(400, "VALIDATION_ERROR", "Valid target_type ('registration' or 'member') and target_id UUID are required.", corsHeaders);
      }
      if (!ext) {
        return errorResponse(400, "VALIDATION_ERROR", "Unsupported image format. Upload WebP, JPEG, or PNG screenshot.", corsHeaders);
      }
      if (sizeBytes === null) {
        return errorResponse(400, "VALIDATION_ERROR", "Compressed screenshot must be under 2 MB.", corsHeaders);
      }

      const prep = await deps.prepareScreenshotUpload({
        userId: actor.id,
        targetType,
        targetId,
        ext,
      });
      if (!prep.ok) {
        return errorResponse(prep.status, prep.code, prep.message, corsHeaders);
      }

      return jsonResponse(
        {
          bucket: "payment-screenshots",
          path: prep.path,
          token: prep.token,
          signed_url: prep.signedUrl,
        },
        200,
        corsHeaders,
      );
    }

    if (action === "attach_screenshot") {
      if (!deps.attachScreenshotRpc) {
        return errorResponse(500, "UNCONFIGURED", "Screenshot attachment is not configured.", corsHeaders);
      }
      const targetType = body.target_type === "member" ? "member" : body.target_type === "registration" ? "registration" : null;
      const targetId = isValidUuid(body.target_id) ? body.target_id.trim() : null;
      const screenshotPath = cleanScreenshotPath(body.screenshot_path, actor.id);

      if (!targetType || !targetId || !screenshotPath) {
        return errorResponse(400, "VALIDATION_ERROR", "Valid target_type, target_id, and screenshot_path are required.", corsHeaders);
      }

      const { data, error } = await deps.attachScreenshotRpc({
        p_user_id: actor.id,
        p_target_type: targetType,
        p_target_id: targetId,
        p_screenshot_path: screenshotPath,
      });

      if (error || !data) {
        const code = error?.code ?? "";
        if (code === "42501") {
          return errorResponse(403, "FORBIDDEN", "You can only upload screenshots for your own registrations.", corsHeaders);
        }
        if (code === "P0002") {
          return errorResponse(404, "NOT_FOUND", "Target registration or membership not found.", corsHeaders);
        }
        if (code === "22023") {
          return errorResponse(400, "VALIDATION_ERROR", error?.message ?? "Invalid screenshot attachment request.", corsHeaders);
        }
        logSecurityEvent("attach_screenshot_rpc_failed", { userId: actor.id, code });
        return errorResponse(500, "UPLOAD_SAVE_FAILED", "Could not save payment screenshot.", corsHeaders);
      }

      const signedUrl = deps.createScreenshotSignedUrl
        ? await deps.createScreenshotSignedUrl(screenshotPath).catch(() => null)
        : null;

      return jsonResponse(
        {
          attached: data,
          screenshot_path: screenshotPath,
          screenshot_url: signedUrl,
        },
        200,
        corsHeaders,
      );
    }

    if (action === "submit_accommodation_utr") {
      if (!deps.submitAccommodationUtrRpc) {
        return errorResponse(500, "UNCONFIGURED", "Accommodation UTR submission is not configured.", corsHeaders);
      }
      const targetType = body.target_type === "member" ? "member" : body.target_type === "leader" ? "leader" : null;
      const targetId = isValidUuid(body.target_id) ? body.target_id.trim() : null;
      const accomUtr = cleanUtr12(body.utr_number);
      if (!targetType || !targetId) {
        return errorResponse(400, "VALIDATION_ERROR", "Valid target_type ('leader' or 'member') and target_id UUID are required.", corsHeaders);
      }
      if (!accomUtr) {
        return errorResponse(400, "INVALID_UTR", "UTR must be exactly 12 numeric digits with no spaces or letters.", corsHeaders);
      }
      let accomShot: string | null = null;
      if (body.screenshot_path !== undefined && body.screenshot_path !== null && body.screenshot_path !== "") {
        accomShot = cleanScreenshotPath(body.screenshot_path, actor.id);
        if (!accomShot) {
          return errorResponse(400, "VALIDATION_ERROR", "Invalid payment screenshot path.", corsHeaders);
        }
      }

      const { data, error } = await deps.submitAccommodationUtrRpc({
        p_user_id: actor.id,
        p_target_type: targetType,
        p_target_id: targetId,
        p_utr_number: accomUtr,
        ...(accomShot ? { p_screenshot_path: accomShot } : {}),
      });

      if (error || !data) {
        const code = error?.code ?? "";
        if (code === "23505") {
          return errorResponse(
            409,
            "DUPLICATE_UTR",
            "This UTR number has already been submitted or rejected earlier and cannot be reused.",
            corsHeaders,
          );
        }
        if (code === "42501") {
          return errorResponse(403, "FORBIDDEN", error?.message ?? "You can only submit UTRs for your own stay/mess record.", corsHeaders);
        }
        if (code === "P0002") {
          return errorResponse(404, "NOT_FOUND", error?.message ?? "Accommodation record not found.", corsHeaders);
        }
        if (code === "22023") {
          return errorResponse(400, "INVALID_STATE", error?.message ?? "Accommodation payment cannot accept UTR in current state.", corsHeaders);
        }
        logSecurityEvent("submit_accommodation_utr_rpc_failed", { userId: actor.id, code });
        return errorResponse(500, "SUBMISSION_FAILED", "Could not record accommodation UTR submission.", corsHeaders);
      }

      const emailOutcome = await deps.sendEmail({
        registrationId: String(data.registration_id),
        eventType: "UTR_SUBMITTED",
        recipientEmail: actor.email,
        subject: `TECHNORITI '27 Stay/Mess UTR Received — Pending Verification`,
        html: `<p>Hello ${escapeHtml(actor.full_name || "Delegate")},</p><p>We received UTR ending in <strong>${escapeHtml(accomUtr.slice(-4))}</strong> for your stay/mess fee of <strong>Rs. ${Number(data.fee_inr ?? 0)}</strong>.</p><p>Current Status: <strong>SUBMITTED</strong>.</p>`,
        idempotencyKey: `accom_utr_submitted:${targetType}:${targetId}:${accomUtr}`,
      });

      return jsonResponse({ accommodation_payment: data, notification: emailOutcome }, 201, corsHeaders);
    }

    const registrationId = body.registration_id;
    const memberId = body.member_id;
    const utrNumber = cleanUtr12(body.utr_number);

    if (!utrNumber) {
      return errorResponse(400, "INVALID_UTR", "UTR must be exactly 12 numeric digits with no spaces or letters.", corsHeaders);
    }

    let screenshotPath: string | null = null;
    if (body.screenshot_path !== undefined && body.screenshot_path !== null && body.screenshot_path !== "") {
      screenshotPath = cleanScreenshotPath(body.screenshot_path, actor.id);
      if (!screenshotPath) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid payment screenshot path.", corsHeaders);
      }
    }

    if (isValidUuid(memberId)) {
      if (!deps.submitMemberUtrRpc) {
        return errorResponse(500, "UNCONFIGURED", "Member UTR submission is not configured.", corsHeaders);
      }

      const { data, error } = await deps.submitMemberUtrRpc({
        p_user_id: actor.id,
        p_member_id: memberId.trim(),
        p_utr_number: utrNumber,
        ...(screenshotPath ? { p_screenshot_path: screenshotPath } : {}),
      });

      if (error || !data) {
        const code = error?.code ?? "";
        if (code === "23505") {
          logSecurityEvent("duplicate_or_reused_utr_blocked", {
            userId: actor.id,
            memberId,
            utrLast4: utrNumber.slice(-4),
          });
          return errorResponse(
            409,
            "DUPLICATE_UTR",
            "This UTR number has already been submitted or rejected earlier and cannot be reused.",
            corsHeaders,
          );
        }
        if (code === "42501") {
          return errorResponse(403, "FORBIDDEN", "You can only submit UTRs for your own team membership.", corsHeaders);
        }
        if (code === "P0002") {
          return errorResponse(404, "NOT_FOUND", "Team membership record not found.", corsHeaders);
        }
        if (code === "22023") {
          return errorResponse(400, "INVALID_STATE", error?.message ?? "Team join pass cannot accept UTR in current state.", corsHeaders);
        }
        logSecurityEvent("submit_member_utr_rpc_failed", { userId: actor.id, code });
        return errorResponse(500, "SUBMISSION_FAILED", "Could not record UTR submission.", corsHeaders);
      }

      const isRefundReview = String(data.payment_status || "") === "REFUND_REVIEW";
      const emailOutcome = await deps.sendEmail({
        registrationId: String(data.registration_id),
        eventType: "UTR_SUBMITTED",
        recipientEmail: actor.email,
        subject: isRefundReview
          ? `TECHNORITI '27 Team Hold Expired — UTR Recorded for Refund Review`
          : `TECHNORITI '27 Team Join UTR Received — Pending Verification`,
        html: isRefundReview
          ? `<p>Hello ${escapeHtml(actor.full_name || "Delegate")},</p><p>Your 30-minute unpaid seat hold expired and the team became full before UTR ending in <strong>${escapeHtml(utrNumber.slice(-4))}</strong> (Rs. ${Number(data.fee_inr ?? 0)}) was submitted.</p><p>We have recorded this UTR for <strong>admin refund review</strong>. No team seat was assigned.</p>`
          : `<p>Hello ${escapeHtml(actor.full_name || "Delegate")},</p><p>We received UTR ending in <strong>${escapeHtml(utrNumber.slice(-4))}</strong> for your team join pass fee of <strong>Rs. ${Number(data.fee_inr ?? 0)}</strong>.</p><p>Current Status: <strong>PENDING VERIFICATION</strong>. Accounts desk reconciliation will confirm your pass once matched with institutional bank records.</p>`,
        idempotencyKey: `member_utr_submitted:${String(data.id)}:${utrNumber}:${isRefundReview ? "refund_review" : "pending"}`,
      });

      return jsonResponse(
        {
          member_payment: data,
          refund_review: isRefundReview,
          ...(isRefundReview
            ? {
                message:
                  "Your 30-minute hold expired and this team is now full. Your UTR has been recorded for admin refund review; no team seat was assigned.",
              }
            : {}),
          notification: emailOutcome,
        },
        201,
        corsHeaders,
      );
    }

    if (!isValidUuid(registrationId)) {
      return errorResponse(400, "VALIDATION_ERROR", "Valid registration_id or member_id UUID is required.", corsHeaders);
    }

    const { data, error } = await deps.submitUtrRpc({
      p_user_id: actor.id,
      p_registration_id: registrationId.trim(),
      p_utr_number: utrNumber,
      ...(screenshotPath ? { p_screenshot_path: screenshotPath } : {}),
    });

    if (error || !data) {
      const code = error?.code ?? "";
      if (code === "23505") {
        logSecurityEvent("duplicate_or_reused_utr_blocked", {
          userId: actor.id,
          registrationId,
          utrLast4: utrNumber.slice(-4),
        });
        return errorResponse(
          409,
          "DUPLICATE_UTR",
          "This UTR number has already been submitted or rejected earlier and cannot be reused.",
          corsHeaders,
        );
      }
      if (code === "42501") {
        return errorResponse(403, "FORBIDDEN", "You can only submit UTRs for your own registration.", corsHeaders);
      }
      if (code === "P0002") {
        return errorResponse(404, "NOT_FOUND", "Registration not found.", corsHeaders);
      }
      if (code === "22023") {
        return errorResponse(400, "INVALID_STATE", error?.message ?? "Registration cannot accept UTR in current state.", corsHeaders);
      }
      logSecurityEvent("submit_utr_rpc_failed", { userId: actor.id, code });
      return errorResponse(500, "SUBMISSION_FAILED", "Could not record UTR submission.", corsHeaders);
    }

    const emailOutcome = await deps.sendEmail({
      registrationId: String(data.registration_id),
      paymentId: String(data.id),
      eventType: "UTR_SUBMITTED",
      recipientEmail: actor.email,
      subject: `TECHNORITI '27 UTR Received — Pending Verification`,
      html: `<p>Hello ${escapeHtml(actor.full_name || "Delegate")},</p><p>We received UTR ending in <strong>${escapeHtml(utrNumber.slice(-4))}</strong> for Rs. ${Number(data.amount_inr ?? 0)}.</p><p>Current Status: <strong>PENDING VERIFICATION</strong>. Accounts desk reconciliation will confirm your pass once matched with institutional bank records.</p>`,
      idempotencyKey: `utr_submitted:${String(data.id)}`,
    });

    return jsonResponse({ payment: data, notification: emailOutcome }, 201, corsHeaders);
  }, allowedOrigins);
}
