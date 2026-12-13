import { authenticateRequest, requirePrivilegedMfa, requireRole, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { sendTransactionalEmail, escapeHtml, type EmailOutcome } from "../_shared/email.ts";
import { errorResponse, jsonResponse, logSecurityEvent, parseJsonBody } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";
import { cleanText, cleanUtr12, isValidUuid, parseStrictInt } from "../_shared/validation.ts";

export interface VerifyPaymentDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  verifyPaymentRpc(params: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }>;
  verifyMemberPaymentRpc?(params: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }>;
  verifyAccommodationPaymentRpc?(params: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }>;
  releaseUtrRpc?(params: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }>;
  fetchPaymentOwnerContext(registrationId: string): Promise<{ email: string; full_name: string; pass_code: string } | null>;
  fetchMemberOwnerContext?(memberId: string): Promise<{ email: string; full_name: string; pass_code: string; registration_id: string } | null>;
  sendEmail(opts: Parameters<typeof sendTransactionalEmail>[1]): Promise<EmailOutcome>;
}

export function makeVerifyPaymentHandler(deps: VerifyPaymentDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["POST"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const forbidden = requireRole(actor, ["admin", "super_admin"], corsHeaders);
    if (forbidden) return forbidden;
    const mfaDenied = requirePrivilegedMfa(actor, corsHeaders);
    if (mfaDenied) return mfaDenied;

    const rateLimited = await enforceRateLimit(
      deps.rateLimiter,
      `verify_payment:${actor.id}`,
      60,
      60,
      corsHeaders,
    );
    if (rateLimited) return rateLimited;

    const parsed = await parseJsonBody<Record<string, unknown>>(req);
    if (!parsed.ok) {
      return errorResponse(parsed.status, "INVALID_JSON", parsed.message, corsHeaders);
    }
    const body = parsed.data;

    if (body.action === "release_utr") {
      if (!deps.releaseUtrRpc) {
        return errorResponse(500, "UNCONFIGURED", "UTR release action is not configured.", corsHeaders);
      }
      const cleanUtr = cleanUtr12(body.utr_number);
      const releaseReason = cleanText(body.reason, 5, 300);
      if (!cleanUtr) {
        return errorResponse(400, "INVALID_UTR", "Valid 12-digit UTR number is required.", corsHeaders);
      }
      if (!releaseReason) {
        return errorResponse(400, "VALIDATION_ERROR", "A release reason (5-300 characters) is required.", corsHeaders);
      }
      const { data, error } = await deps.releaseUtrRpc({
        p_admin_id: actor.id,
        p_utr_number: cleanUtr,
        p_reason: releaseReason,
      });
      if (error || !data) {
        const code = error?.code ?? "";
        if (code === "42501") {
          return errorResponse(403, "FORBIDDEN", "Admin authorization required.", corsHeaders);
        }
        if (code === "P0002") {
          return errorResponse(404, "NOT_FOUND", error?.message ?? "UTR claim not found in ledger.", corsHeaders);
        }
        if (code === "22023") {
          return errorResponse(400, "VALIDATION_ERROR", error?.message ?? "Cannot release UTR in current state.", corsHeaders);
        }
        logSecurityEvent("admin_release_utr_rpc_failed", { adminId: actor.id, code });
        return errorResponse(500, "RELEASE_FAILED", "Could not release UTR claim.", corsHeaders);
      }
      return jsonResponse({ utr_release: data }, 200, corsHeaders);
    }

    const paymentKind = body.payment_kind;
    const targetType = body.target_type === "member" ? "member" : body.target_type === "leader" ? "leader" : null;
    const targetId = body.target_id;
    const paymentId = body.payment_id;
    const memberId = body.member_id;
    const decision = body.decision;

    if (paymentKind === "accommodation") {
      if (!targetType || !isValidUuid(targetId)) {
        return errorResponse(400, "VALIDATION_ERROR", "Valid target_type ('leader' or 'member') and target_id UUID are required.", corsHeaders);
      }
    } else if (!isValidUuid(paymentId) && !isValidUuid(memberId)) {
      return errorResponse(400, "VALIDATION_ERROR", "Valid payment_id or member_id UUID is required.", corsHeaders);
    }
    if (decision !== "VERIFIED" && decision !== "REJECTED") {
      return errorResponse(400, "VALIDATION_ERROR", "decision must be 'VERIFIED' or 'REJECTED'.", corsHeaders);
    }

    let confirmedAmount: number | null = null;
    let rejectionReason: string | null = null;

    if (decision === "VERIFIED") {
      const amt = parseStrictInt(body.confirmed_amount_inr, 0, 1_000_000);
      if (amt === null) {
        return errorResponse(400, "VALIDATION_ERROR", "confirmed_amount_inr matching bank statement (integer INR) is required to verify payment.", corsHeaders);
      }
      confirmedAmount = amt;
    } else {
      rejectionReason = cleanText(body.rejection_reason, 5, 300);
      if (!rejectionReason) {
        return errorResponse(400, "VALIDATION_ERROR", "A rejection_reason (5-300 characters) is required when rejecting payment.", corsHeaders);
      }
    }

    if (paymentKind === "accommodation") {
      if (!deps.verifyAccommodationPaymentRpc) {
        return errorResponse(500, "UNCONFIGURED", "Accommodation payment verifier is not configured.", corsHeaders);
      }
      const { data, error } = await deps.verifyAccommodationPaymentRpc({
        p_admin_id: actor.id,
        p_target_type: targetType,
        p_target_id: String(targetId).trim(),
        p_decision: decision,
        p_rejection_reason: rejectionReason,
        p_confirmed_amount_inr: confirmedAmount,
      });
      if (error || !data) {
        const code = error?.code ?? "";
        if (code === "42501") {
          return errorResponse(403, "FORBIDDEN", "Admin authorization required.", corsHeaders);
        }
        if (code === "P0002") {
          return errorResponse(404, "NOT_FOUND", "Accommodation payment record not found.", corsHeaders);
        }
        if (code === "22023") {
          const msg = error?.message ?? "Invalid accommodation payment verification state.";
          const status = msg.includes("already been processed") ? 409 : 400;
          return errorResponse(status, status === 409 ? "ALREADY_PROCESSED" : "VALIDATION_ERROR", msg, corsHeaders);
        }
        logSecurityEvent("verify_accommodation_payment_rpc_failed", { adminId: actor.id, code });
        return errorResponse(500, "VERIFICATION_FAILED", "Could not verify accommodation payment.", corsHeaders);
      }
      let emailOutcome: EmailOutcome = { sent: false, status: "SKIPPED_UNCONFIGURED" };
      try {
        const ownerCtx = targetType === "member" && deps.fetchMemberOwnerContext
          ? await deps.fetchMemberOwnerContext(String(data.member_id ?? targetId))
          : await deps.fetchPaymentOwnerContext(String(data.registration_id));
        if (ownerCtx?.email) {
          const passCode = String(data.pass_code ?? ownerCtx.pass_code ?? "");
          const regId = String(data.registration_id ?? (ownerCtx as { registration_id?: string }).registration_id ?? "");
          const feeInr = Number(data.fee_inr ?? 0);
          const idempSuffix = `${targetType}:${String(targetId)}:${String(data.verified_at ?? "")}`;
          if (decision === "VERIFIED") {
            emailOutcome = await deps.sendEmail({
              registrationId: regId || undefined,
              eventType: "PAYMENT_VERIFIED",
              recipientEmail: ownerCtx.email,
              subject: `TECHNORITI '27 Stay/Mess Payment Confirmed (${passCode})`,
              html: `<p>Hello ${escapeHtml(ownerCtx.full_name)},</p><p>Your stay/mess fee of <strong>Rs. ${feeInr}</strong> has been verified by the BCE Bhagalpur Accounts Desk for pass <strong>${escapeHtml(passCode)}</strong>.</p>`,
              idempotencyKey: `accom_pay_verified:${idempSuffix}`,
            });
          } else {
            emailOutcome = await deps.sendEmail({
              registrationId: regId || undefined,
              eventType: "PAYMENT_REJECTED",
              recipientEmail: ownerCtx.email,
              subject: `TECHNORITI '27 Stay/Mess Payment Action Required (${passCode})`,
              html: `<p>Hello ${escapeHtml(ownerCtx.full_name)},</p><p>Your submitted stay/mess UTR for pass <strong>${escapeHtml(passCode)}</strong> could not be verified. Reason: <strong>${escapeHtml(rejectionReason ?? "")}</strong>.</p><p>Please sign in to submit a valid UTR retry from your dashboard.</p>`,
              idempotencyKey: `accom_pay_rejected:${idempSuffix}`,
            });
          }
        }
      } catch (emailErr) {
        logSecurityEvent("accommodation_notification_failed", {
          adminId: actor.id,
          targetType,
          decision,
          error: emailErr instanceof Error ? emailErr.message : "unknown",
        });
        emailOutcome = { sent: false, status: "FAILED" };
      }
      return jsonResponse({ accommodation_payment: data, notification: emailOutcome }, 200, corsHeaders);
    }

    if (isValidUuid(memberId)) {
      if (!deps.verifyMemberPaymentRpc) {
        return errorResponse(500, "UNCONFIGURED", "Member payment verifier is not configured.", corsHeaders);
      }

      const { data, error } = await deps.verifyMemberPaymentRpc({
        p_admin_id: actor.id,
        p_member_id: memberId.trim(),
        p_decision: decision,
        p_rejection_reason: rejectionReason,
        p_confirmed_amount_inr: confirmedAmount,
      });

      if (error || !data) {
        const code = error?.code ?? "";
        if (code === "42501") {
          return errorResponse(403, "FORBIDDEN", "Admin authorization required.", corsHeaders);
        }
        if (code === "P0002") {
          return errorResponse(404, "NOT_FOUND", "Team join payment record not found.", corsHeaders);
        }
        if (code === "22023") {
          const msg = error?.message ?? "Invalid payment verification state.";
          const status = msg.includes("already been processed") ? 409 : 400;
          return errorResponse(status, status === 409 ? "ALREADY_PROCESSED" : "VALIDATION_ERROR", msg, corsHeaders);
        }
        logSecurityEvent("verify_member_payment_rpc_failed", { adminId: actor.id, code });
        return errorResponse(500, "VERIFICATION_FAILED", "Could not verify team join payment.", corsHeaders);
      }

      let emailOutcome: EmailOutcome = { sent: false, status: "SKIPPED_UNCONFIGURED" };
      const memberCtx = deps.fetchMemberOwnerContext
        ? await deps.fetchMemberOwnerContext(String(data.id))
        : null;
      if (memberCtx?.email) {
        if (decision === "VERIFIED") {
          emailOutcome = await deps.sendEmail({
            registrationId: memberCtx.registration_id,
            eventType: "PAYMENT_VERIFIED",
            recipientEmail: memberCtx.email,
            subject: `TECHNORITI '27 Team Join Pass Confirmed (${memberCtx.pass_code})`,
            html: `<p>Hello ${escapeHtml(memberCtx.full_name)},</p><p>Your team join pass fee of <strong>Rs. ${Number(data.fee_inr ?? 0)}</strong> has been verified for team <strong>${escapeHtml(memberCtx.pass_code)}</strong>.</p>`,
            idempotencyKey: `member_pay_verified:${String(data.id)}:${String(data.verified_at ?? "")}`,
          });
        } else if (String(data.payment_status || "") === "REFUNDED") {
          emailOutcome = await deps.sendEmail({
            registrationId: memberCtx.registration_id,
            eventType: "PAYMENT_REJECTED",
            recipientEmail: memberCtx.email,
            subject: `TECHNORITI '27 Team Join Refund Closed (${memberCtx.pass_code})`,
            html: `<p>Hello ${escapeHtml(memberCtx.full_name)},</p><p>Your hold-expired UTR review for team <strong>${escapeHtml(memberCtx.pass_code)}</strong> has been closed with no team seat assigned. Note: <strong>${escapeHtml(rejectionReason ?? "")}</strong>.</p><p>This refunded UTR cannot be reused. Please join another open team if you still wish to participate.</p>`,
            idempotencyKey: `member_pay_refunded:${String(data.id)}:${String(data.verified_at ?? "")}`,
          });
        } else {
          emailOutcome = await deps.sendEmail({
            registrationId: memberCtx.registration_id,
            eventType: "PAYMENT_REJECTED",
            recipientEmail: memberCtx.email,
            subject: `TECHNORITI '27 Team Join Payment Action Required (${memberCtx.pass_code})`,
            html: `<p>Hello ${escapeHtml(memberCtx.full_name)},</p><p>Your submitted UTR for team <strong>${escapeHtml(memberCtx.pass_code)}</strong> could not be verified. Reason: <strong>${escapeHtml(rejectionReason ?? "")}</strong>.</p><p>Please sign in to submit a valid UTR retry from your dashboard.</p>`,
            idempotencyKey: `member_pay_rejected:${String(data.id)}:${String(data.verified_at ?? "")}`,
          });
        }
      }

      return jsonResponse({ member_payment: data, notification: emailOutcome }, 200, corsHeaders);
    }

    if (!isValidUuid(paymentId)) {
      return errorResponse(400, "VALIDATION_ERROR", "Valid payment_id UUID is required.", corsHeaders);
    }

    const { data, error } = await deps.verifyPaymentRpc({
      p_admin_id: actor.id,
      p_payment_id: paymentId.trim(),
      p_decision: decision,
      p_rejection_reason: rejectionReason,
      p_confirmed_amount_inr: confirmedAmount,
    });

    if (error || !data) {
      const code = error?.code ?? "";
      if (code === "42501") {
        return errorResponse(403, "FORBIDDEN", "Admin authorization required.", corsHeaders);
      }
      if (code === "P0002") {
        return errorResponse(404, "NOT_FOUND", "Payment record not found.", corsHeaders);
      }
      if (code === "22023") {
        const msg = error?.message ?? "Invalid payment verification state.";
        const status = msg.includes("already been processed") ? 409 : 400;
        return errorResponse(status, status === 409 ? "ALREADY_PROCESSED" : "VALIDATION_ERROR", msg, corsHeaders);
      }
      logSecurityEvent("verify_payment_rpc_failed", { adminId: actor.id, code });
      return errorResponse(500, "VERIFICATION_FAILED", "Could not verify payment.", corsHeaders);
    }

    let emailOutcome: EmailOutcome = { sent: false, status: "SKIPPED_UNCONFIGURED" };
    const regCtx = await deps.fetchPaymentOwnerContext(String(data.registration_id));
    if (regCtx?.email) {
      if (decision === "VERIFIED") {
        emailOutcome = await deps.sendEmail({
          registrationId: String(data.registration_id),
          paymentId: String(data.id),
          eventType: "PAYMENT_VERIFIED",
          recipientEmail: regCtx.email,
          subject: `TECHNORITI '27 Pass Confirmed (${regCtx.pass_code})`,
          html: `<p>Hello ${escapeHtml(regCtx.full_name)},</p><p>Your payment of <strong>Rs. ${Number(data.amount_inr ?? 0)}</strong> has been verified by the BCE Bhagalpur Accounts Desk.</p><p>Official Pass Code: <strong>${escapeHtml(regCtx.pass_code)}</strong>.</p>`,
          idempotencyKey: `pay_verified:${String(data.id)}`,
        });
      } else {
        emailOutcome = await deps.sendEmail({
          registrationId: String(data.registration_id),
          paymentId: String(data.id),
          eventType: "PAYMENT_REJECTED",
          recipientEmail: regCtx.email,
          subject: `TECHNORITI '27 Payment Action Required (${regCtx.pass_code})`,
          html: `<p>Hello ${escapeHtml(regCtx.full_name)},</p><p>Your submitted UTR could not be verified. Reason: <strong>${escapeHtml(rejectionReason ?? "")}</strong>.</p><p>Please sign in to submit a valid UTR retry from your dashboard.</p>`,
          idempotencyKey: `pay_rejected:${String(data.id)}`,
        });
      }
    }

    return jsonResponse({ payment: data, notification: emailOutcome }, 200, corsHeaders);
  }, allowedOrigins);
}
