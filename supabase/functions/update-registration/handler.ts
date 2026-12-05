import { authenticateRequest, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler, requireRegistrationOpen } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, logSecurityEvent, parseJsonBody } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";
import { cleanPhone10, cleanText, isValidCompetitionId, isValidUuid, parseStrictInt } from "../_shared/validation.ts";

export interface UpdateRegistrationDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  isRegistrationOpen?(): boolean;
  updateRegistrationRpc(params: Record<string, unknown>): Promise<{
    data: Record<string, unknown> | null;
    error: { code?: string; message: string } | null;
  }>;
}

const FORBIDDEN_CLIENT_FIELDS = [
  "user_id",
  "userId",
  "role",
  "status",
  "computed_total_inr",
  "total_amount",
  "totalPayable",
  "amount",
  "amount_inr",
  "pass_code",
];

const VALID_ACCOMMODATIONS = new Set(["none", "lodging", "mess", "both"]);

export function makeUpdateRegistrationHandler(deps: UpdateRegistrationDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["POST", "PATCH"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const rateLimited = await enforceRateLimit(
      deps.rateLimiter,
      `update_reg:${actor.id}`,
      25,
      300,
      corsHeaders,
    );
    if (rateLimited) return rateLimited;

    const closedRes = requireRegistrationOpen(corsHeaders, deps.isRegistrationOpen);
    if (closedRes) return closedRes;

    const parsed = await parseJsonBody<Record<string, unknown>>(req);
    if (!parsed.ok) {
      return errorResponse(parsed.status, "INVALID_JSON", parsed.message, corsHeaders);
    }
    const body = parsed.data;

    for (const forbidden of FORBIDDEN_CLIENT_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body, forbidden)) {
        logSecurityEvent("mass_assignment_or_price_tamper_attempt", {
          userId: actor.id,
          field: forbidden,
          endpoint: "update-registration",
        });
        return errorResponse(
          400,
          "FORBIDDEN_FIELDS",
          `Client-supplied field '${forbidden}' is not accepted. Totals and status are calculated server-side.`,
          corsHeaders,
        );
      }
    }

    const registrationId = isValidUuid(body.registration_id) ? body.registration_id.trim() : null;
    if (!registrationId) {
      return errorResponse(400, "VALIDATION_ERROR", "A valid registration_id is required.", corsHeaders);
    }

    const fullName = cleanText(body.full_name, 2, 120);
    const teamName = cleanText(body.team_name, 2, 80);
    const rollNumber = cleanText(body.roll_number, 2, 40);
    const phone = cleanPhone10(body.phone);
    const college = cleanText(body.college, 2, 160);
    const branch = cleanText(body.branch, 2, 120);
    const primaryArenaId = isValidCompetitionId(body.primary_arena_id) ? body.primary_arena_id.trim() : null;
    const accommodationId = typeof body.accommodation_id === "string" && VALID_ACCOMMODATIONS.has(body.accommodation_id)
      ? body.accommodation_id
      : null;

    const teamSize = parseStrictInt(body.team_size, 1, 20);
    if (!fullName || !teamName || !rollNumber || !phone || !college || !branch || !primaryArenaId || !accommodationId) {
      return errorResponse(400, "VALIDATION_ERROR", "All delegate, team name (2..80 chars), arena, phone (10 digits), and accommodation fields are required.", corsHeaders);
    }

    if (teamSize === null) {
      return errorResponse(400, "VALIDATION_ERROR", "Team size must be a whole number between 1 and 20.", corsHeaders);
    }

    const rawAdditional = body.additional_arena_ids ?? [];
    if (!Array.isArray(rawAdditional) || rawAdditional.length > 10) {
      return errorResponse(400, "VALIDATION_ERROR", "Additional arenas must be an array of at most 10 competition IDs.", corsHeaders);
    }

    const additionalArenaIds: string[] = [];
    for (const item of rawAdditional) {
      if (!isValidCompetitionId(item)) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid competition ID in additional_arena_ids.", corsHeaders);
      }
      const cleanId = item.trim();
      if (cleanId !== primaryArenaId && !additionalArenaIds.includes(cleanId)) {
        additionalArenaIds.push(cleanId);
      }
    }

    const { data, error } = await deps.updateRegistrationRpc({
      p_user_id: actor.id,
      p_registration_id: registrationId,
      p_full_name: fullName,
      p_roll_number: rollNumber,
      p_phone: phone,
      p_college: college,
      p_branch: branch,
      p_primary_arena_id: primaryArenaId,
      p_team_size: teamSize,
      p_additional_arena_ids: additionalArenaIds,
      p_accommodation_id: accommodationId,
      p_team_name: teamName,
    });

    if (error || !data) {
      const code = error?.code ?? "";
      if (code === "22023") {
        return errorResponse(400, "VALIDATION_ERROR", error?.message ?? "Registration cannot be edited with the provided details.", corsHeaders);
      }
      if (code === "P0002") {
        return errorResponse(404, "NOT_FOUND", "Registration not found.", corsHeaders);
      }
      if (code === "42501") {
        return errorResponse(403, "FORBIDDEN", error?.message ?? "You do not have permission to edit this registration.", corsHeaders);
      }
      logSecurityEvent("update_registration_rpc_failed", { userId: actor.id, code });
      return errorResponse(500, "UPDATE_FAILED", "Could not update registration.", corsHeaders);
    }

    return jsonResponse({ registration: data }, 200, corsHeaders);
  }, allowedOrigins);
}
