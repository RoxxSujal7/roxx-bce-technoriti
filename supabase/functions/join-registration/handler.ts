import { authenticateRequest, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler, requireDbRegistrationOpen } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, logSecurityEvent, parseJsonBody } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";
import { cleanText } from "../_shared/validation.ts";

export interface JoinRegistrationDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  isRegistrationOpen?(): boolean;
  checkRegistrationOpen?(): Promise<boolean | null>;
  joinByCodeRpc(params: { p_user_id: string; p_pass_code: string }): Promise<{
    data: Record<string, unknown> | null;
    error: { code?: string; message: string } | null;
  }>;
  upiConfig?: { vpa: string; payeeName: string };
}

export function makeJoinRegistrationHandler(deps: JoinRegistrationDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["POST"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const rateLimited = await enforceRateLimit(
      deps.rateLimiter,
      `join_reg:${actor.id}`,
      25,
      300,
      corsHeaders,
    );
    if (rateLimited) return rateLimited;

    const closedRes = await requireDbRegistrationOpen(
      corsHeaders,
      deps.checkRegistrationOpen,
      deps.isRegistrationOpen,
    );
    if (closedRes) return closedRes;

    const parsed = await parseJsonBody<Record<string, unknown>>(req);
    if (!parsed.ok) {
      return errorResponse(parsed.status, "INVALID_JSON", parsed.message, corsHeaders);
    }

    const rawCode = cleanText(parsed.data.pass_code, 5, 32);
    if (!rawCode) {
      return errorResponse(400, "VALIDATION_ERROR", "Please enter a valid team code (e.g. TR27-...).", corsHeaders);
    }

    const normalizedCode = rawCode.toUpperCase();
    const { data, error } = await deps.joinByCodeRpc({
      p_user_id: actor.id,
      p_pass_code: normalizedCode,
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

    const upiVpa = (deps.upiConfig?.vpa ?? Deno.env.get("UPI_VPA") ?? "").trim();
    const upiPayeeName =
      (deps.upiConfig?.payeeName ?? Deno.env.get("UPI_PAYEE_NAME") ?? "Technoriti '27, BCE Bhagalpur").trim() ||
      "Technoriti '27, BCE Bhagalpur";
    const feeInr = Number(data.fee_inr ?? 0);
    const passCode = String(data.pass_code ?? normalizedCode);

    return jsonResponse(
      {
        membership: data,
        upi_payment: {
          configured: Boolean(upiVpa),
          vpa: upiVpa || null,
          payee_name: upiPayeeName,
          amount_inr: feeInr,
          transaction_note: `${passCode} JOIN`,
        },
      },
      200,
      corsHeaders,
    );
  }, allowedOrigins);
}
