import { authenticateRequest, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler, requireDbRegistrationOpen } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, logSecurityEvent, parseJsonBody } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";
import { cleanText, isValidUuid } from "../_shared/validation.ts";

export interface JoinRegistrationDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  isRegistrationOpen?(): boolean;
  checkRegistrationOpen?(): Promise<boolean | null>;
  previewByCodeRpc?(params: { p_user_id: string; p_pass_code: string }): Promise<{
    data: unknown;
    error: { code?: string; message: string } | null;
  }>;
  joinByCodeRpc(params: { p_user_id: string; p_pass_code: string; p_wants_mess?: boolean; p_wants_stay?: boolean }): Promise<{
    data: Record<string, unknown> | null;
    error: { code?: string; message: string } | null;
  }>;
  updateMemberAccommodationRpc?(params: {
    p_actor_id: string;
    p_registration_id: string;
    p_member_id: string | null;
    p_wants_mess: boolean;
    p_wants_stay: boolean;
  }): Promise<{
    data: Record<string, unknown> | null;
    error: { code?: string; message: string } | null;
  }>;
  removeTeamMemberRpc?(params: {
    p_actor_id: string;
    p_registration_id: string;
    p_member_id: string;
  }): Promise<{
    data: Record<string, unknown> | null;
    error: { code?: string; message: string } | null;
  }>;
  removeScreenshot?(path: string): Promise<void>;
  getPaymentSettings?(): Promise<Record<string, unknown> | null>;
  getRegistrationSummary?(registrationId: string): Promise<Record<string, unknown> | null>;
  upiConfig?: { vpa: string; payeeName: string };
}

function buildPaymentDetails(paymentRow: Record<string, unknown> | null) {
  const bankName = String(paymentRow?.bank_name ?? "").trim();
  const accountNumber = String(paymentRow?.account_number ?? "").trim();
  const ifscCode = String(paymentRow?.ifsc_code ?? "").trim().toUpperCase();
  const bankConfigured = Boolean(bankName && accountNumber && ifscCode);
  return {
    configured: bankConfigured,
    method: "bank_transfer",
    bank_name: bankName || null,
    account_number: accountNumber || null,
    ifsc_code: ifscCode || null,
  };
}

export function makeJoinRegistrationHandler(deps: JoinRegistrationDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["POST", "PATCH", "DELETE"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const [rateLimited, closedRes] = await Promise.all([
      enforceRateLimit(
        deps.rateLimiter,
        `join_reg:${actor.id}`,
        40,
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

    if (req.method === "DELETE") {
      if (!deps.removeTeamMemberRpc) {
        return errorResponse(500, "UNCONFIGURED", "Member removal is not configured.", corsHeaders);
      }
      const regId = isValidUuid(parsed.data.registration_id) ? parsed.data.registration_id.trim() : null;
      const memberId = isValidUuid(parsed.data.member_id) ? parsed.data.member_id.trim() : null;
      if (!regId || !memberId) {
        return errorResponse(400, "VALIDATION_ERROR", "Valid registration_id and member_id UUIDs are required.", corsHeaders);
      }

      const { data, error } = await deps.removeTeamMemberRpc({
        p_actor_id: actor.id,
        p_registration_id: regId,
        p_member_id: memberId,
      });

      if (error || !data) {
        const code = error?.code ?? "";
        if (code === "22023") {
          return errorResponse(400, "VALIDATION_ERROR", error?.message ?? "This team member cannot be removed.", corsHeaders);
        }
        if (code === "42501") {
          return errorResponse(403, "FORBIDDEN", error?.message ?? "Only the team leader can remove team members.", corsHeaders);
        }
        if (code === "P0002") {
          return errorResponse(404, "NOT_FOUND", error?.message ?? "Team member not found.", corsHeaders);
        }
        logSecurityEvent("remove_team_member_rpc_failed", { userId: actor.id, code });
        return errorResponse(500, "REMOVE_FAILED", "Could not remove team member.", corsHeaders);
      }

      const shotPath = typeof data.screenshot_path === "string" ? data.screenshot_path : null;
      if (shotPath && deps.removeScreenshot) {
        await deps.removeScreenshot(shotPath).catch(() => {});
      }

      const { screenshot_path: _omit, ...safeRemoved } = data;
      return jsonResponse({ removed: safeRemoved }, 200, corsHeaders);
    }

    const action = typeof parsed.data.action === "string" ? parsed.data.action.trim() : "";
    if (req.method === "PATCH" || action === "update_accommodation") {
      if (!deps.updateMemberAccommodationRpc) {
        return errorResponse(500, "UNCONFIGURED", "Accommodation update is not configured.", corsHeaders);
      }
      const regId = isValidUuid(parsed.data.registration_id) ? parsed.data.registration_id.trim() : null;
      const rawMemberId = parsed.data.member_id;
      const memberId = rawMemberId === undefined || rawMemberId === null || rawMemberId === ""
        ? null
        : isValidUuid(rawMemberId)
          ? rawMemberId.trim()
          : undefined;
      if (!regId || memberId === undefined) {
        return errorResponse(400, "VALIDATION_ERROR", "Valid registration_id and optional member_id UUID are required.", corsHeaders);
      }
      if (typeof parsed.data.wants_mess !== "boolean" || typeof parsed.data.wants_stay !== "boolean") {
        return errorResponse(400, "VALIDATION_ERROR", "wants_mess and wants_stay booleans are required.", corsHeaders);
      }
      const { data: updatedAccom, error: accomErr } = await deps.updateMemberAccommodationRpc({
        p_actor_id: actor.id,
        p_registration_id: regId,
        p_member_id: memberId,
        p_wants_mess: parsed.data.wants_mess,
        p_wants_stay: parsed.data.wants_stay,
      });
      if (accomErr || !updatedAccom) {
        const code = accomErr?.code ?? "";
        if (code === "22023") {
          return errorResponse(400, "VALIDATION_ERROR", accomErr?.message ?? "Accommodation choice cannot be updated.", corsHeaders);
        }
        if (code === "42501") {
          return errorResponse(403, "FORBIDDEN", accomErr?.message ?? "You can only update your own stay/mess choice.", corsHeaders);
        }
        if (code === "P0002") {
          return errorResponse(404, "NOT_FOUND", accomErr?.message ?? "Record not found.", corsHeaders);
        }
        logSecurityEvent("update_member_accommodation_rpc_failed", { userId: actor.id, code });
        return errorResponse(500, "UPDATE_FAILED", "Could not update stay/mess choice.", corsHeaders);
      }
      return jsonResponse({ accommodation: updatedAccom }, 200, corsHeaders);
    }

    if (action === "preview") {
      const rawPreviewCode = cleanText(parsed.data.pass_code, 4, 32);
      if (!rawPreviewCode || !deps.previewByCodeRpc) {
        const paymentRow = deps.getPaymentSettings ? await deps.getPaymentSettings().catch(() => null) : null;
        return jsonResponse({ matches: [], payment_details: buildPaymentDetails(paymentRow) }, 200, corsHeaders);
      }

      const [paymentRow, { data: previewData, error: previewErr }] = await Promise.all([
        deps.getPaymentSettings ? deps.getPaymentSettings().catch(() => null) : Promise.resolve(null),
        deps.previewByCodeRpc({
          p_user_id: actor.id,
          p_pass_code: rawPreviewCode.toUpperCase(),
        }),
      ]);
      const paymentDetails = buildPaymentDetails(paymentRow);
      if (previewErr) {
        logSecurityEvent("preview_registration_rpc_failed", { userId: actor.id, code: previewErr.code ?? "" });
        return jsonResponse({ matches: [], payment_details: paymentDetails }, 200, corsHeaders);
      }
      return jsonResponse(
        {
          matches: Array.isArray(previewData) ? previewData : [],
          payment_details: paymentDetails,
        },
        200,
        corsHeaders,
      );
    }

    const rawCode = cleanText(parsed.data.pass_code, 5, 32);
    if (!rawCode) {
      return errorResponse(400, "VALIDATION_ERROR", "Please enter a valid team code (e.g. TR27-...).", corsHeaders);
    }

    const wantsMess = parsed.data.wants_mess === true;
    const wantsStay = parsed.data.wants_stay === true;
    const normalizedCode = rawCode.toUpperCase();
    const { data, error } = await deps.joinByCodeRpc({
      p_user_id: actor.id,
      p_pass_code: normalizedCode,
      p_wants_mess: wantsMess,
      p_wants_stay: wantsStay,
    });

    if (error || !data) {
      const code = error?.code ?? "";
      if (code === "22023") {
        return errorResponse(400, "VALIDATION_ERROR", error?.message ?? "Unable to join with this team code.", corsHeaders);
      }
      if (code === "P0002") {
        return errorResponse(404, "NOT_FOUND", error?.message ?? "Team code not found.", corsHeaders);
      }
      if (code === "42501") {
        return errorResponse(403, "FORBIDDEN", error?.message ?? "Account not permitted to join.", corsHeaders);
      }
      logSecurityEvent("join_registration_rpc_failed", { userId: actor.id, code });
      return errorResponse(500, "JOIN_FAILED", "Could not join team registration.", corsHeaders);
    }

    const regId = typeof data.registration_id === "string" ? data.registration_id : "";
    const [paymentRow, summaryRow] = await Promise.all([
      deps.getPaymentSettings ? deps.getPaymentSettings().catch(() => null) : Promise.resolve(null),
      regId && deps.getRegistrationSummary ? deps.getRegistrationSummary(regId).catch(() => null) : Promise.resolve(null),
    ]);
    const paymentDetails = buildPaymentDetails(paymentRow);
    const enrichedMembership = summaryRow
      ? {
          ...summaryRow,
          ...data,
        }
      : data;

    const upiVpa = (deps.upiConfig?.vpa ?? Deno.env.get("UPI_VPA") ?? "").trim();
    const upiPayeeName =
      (deps.upiConfig?.payeeName ?? Deno.env.get("UPI_PAYEE_NAME") ?? "Technoriti '27, BCE Bhagalpur").trim() ||
      "Technoriti '27, BCE Bhagalpur";
    const feeInr = Number(enrichedMembership.fee_inr ?? 0);
    const passCode = String(enrichedMembership.pass_code ?? normalizedCode);

    return jsonResponse(
      {
        membership: enrichedMembership,
        payment_details: paymentDetails,
        upi_payment: {
          ...paymentDetails,
          configured: paymentDetails.configured || Boolean(upiVpa),
          vpa: upiVpa || null,
          payee_name: paymentDetails.bank_name || upiPayeeName,
          amount_inr: feeInr,
          transaction_note: `${passCode} JOIN`,
        },
      },
      200,
      corsHeaders,
    );
  }, allowedOrigins);
}
