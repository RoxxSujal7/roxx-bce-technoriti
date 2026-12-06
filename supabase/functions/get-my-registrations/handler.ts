import { authenticateRequest, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { errorResponse, jsonResponse } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";

export interface GetMyRegistrationsDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  fetchUserDashboard(userId: string): Promise<{
    profile: Record<string, unknown> | null;
    registrations: Record<string, unknown>[];
    joinedRegistrations?: Record<string, unknown>[];
    coordinatorAssignments: Record<string, unknown>[];
    pricingSettings?: Record<string, unknown> | null;
    paymentSettings?: Record<string, unknown> | null;
    error: string | null;
  }>;
  upiConfig?: { vpa: string; payeeName: string };
}

export function makeGetMyRegistrationsHandler(deps: GetMyRegistrationsDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["GET"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const rateLimited = await enforceRateLimit(
      deps.rateLimiter,
      `my_regs:${actor.id}`,
      60,
      60,
      corsHeaders,
    );
    if (rateLimited) return rateLimited;

    const result = await deps.fetchUserDashboard(actor.id);
    if (result.error) {
      return errorResponse(500, "FETCH_FAILED", "Could not load your registrations.", corsHeaders);
    }

    const bankName = String(result.paymentSettings?.bank_name ?? "").trim();
    const accountNumber = String(result.paymentSettings?.account_number ?? "").trim();
    const ifscCode = String(result.paymentSettings?.ifsc_code ?? "").trim().toUpperCase();
    const bankConfigured = Boolean(bankName && accountNumber && ifscCode);

    const paymentDetails = {
      configured: bankConfigured,
      method: "bank_transfer",
      bank_name: bankName || null,
      account_number: accountNumber || null,
      ifsc_code: ifscCode || null,
    };

    const joinedRegistrations = result.joinedRegistrations ?? [];
    const verifiedCount =
      result.registrations.filter((r) => String(r.status ?? "") === "VERIFIED").length +
      joinedRegistrations.filter((r) => String(r.member_payment_status ?? "") === "VERIFIED").length;
    const hasPaidFirstPass = Boolean(result.profile?.has_paid_first_pass) || verifiedCount > 0;

    return jsonResponse(
      {
        profile: result.profile,
        registrations: result.registrations,
        joined_registrations: joinedRegistrations,
        coordinator_assignments: result.coordinatorAssignments,
        pricing_settings: result.pricingSettings ?? null,
        payment_details: paymentDetails,
        has_paid_first_pass: hasPaidFirstPass,
        user_team_count: hasPaidFirstPass ? Math.max(1, verifiedCount) : 0,
        upi_config: {
          ...paymentDetails,
          vpa: null,
          payee_name: bankName || "Technoriti '27, BCE Bhagalpur",
        },
      },
      200,
      corsHeaders,
    );
  }, allowedOrigins);
}
