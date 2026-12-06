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

    const upiVpa = (deps.upiConfig?.vpa ?? Deno.env.get("UPI_VPA") ?? "").trim();
    const upiPayeeName = (deps.upiConfig?.payeeName ?? Deno.env.get("UPI_PAYEE_NAME") ?? "Technoriti '27, BCE Bhagalpur").trim() || "Technoriti '27, BCE Bhagalpur";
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
        has_paid_first_pass: hasPaidFirstPass,
        user_team_count: hasPaidFirstPass ? Math.max(1, verifiedCount) : 0,
        upi_config: {
          configured: Boolean(upiVpa),
          vpa: upiVpa || null,
          payee_name: upiPayeeName,
        },
      },
      200,
      corsHeaders,
    );
  }, allowedOrigins);
}
