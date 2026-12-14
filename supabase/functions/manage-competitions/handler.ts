import { authenticateRequest, requirePrivilegedMfa, requireRole, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, parseJsonBody } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";
import { cleanText, isValidCompetitionId, MAX_TEAM_SIZE, parseStrictInt } from "../_shared/validation.ts";

export interface ManageCompetitionsDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  listCatalog(): Promise<{
    competitions: Record<string, unknown>[];
    accommodationPlans: Record<string, unknown>[];
    pricingSettings?: Record<string, unknown> | null;
    paymentSettings?: Record<string, unknown> | null;
    error: string | null;
  }>;
  updateCompetition(
    id: string,
    updates: Record<string, unknown>,
    actorId?: string,
  ): Promise<{ data: Record<string, unknown> | null; error: string | null; audited?: boolean }>;
  updateAccommodationPlan(
    id: string,
    updates: Record<string, unknown>,
    actorId?: string,
  ): Promise<{ data: Record<string, unknown> | null; error: string | null; audited?: boolean }>;
  updatePricingSettings?(
    firstTeamFeeInr: number,
    repeatTeamFeeInr: number,
    actorId: string,
  ): Promise<{ data: Record<string, unknown> | null; error: string | null; audited?: boolean }>;
  updateRegistrationOpen?(
    registrationOpen: boolean,
    actorId: string,
  ): Promise<{ data: Record<string, unknown> | null; error: string | null; audited?: boolean }>;
  updatePortalGates?(
    gates: {
      registration_open?: boolean;
      signup_open?: boolean;
      signin_open?: boolean;
      prizes_visible?: boolean;
      registration_closes_at?: string | null;
    },
    actorId: string,
  ): Promise<{ data: Record<string, unknown> | null; error: string | null; audited?: boolean }>;
  updatePaymentSettings?(
    bankName: string,
    accountNumber: string,
    ifscCode: string,
    actorId: string,
  ): Promise<{ data: Record<string, unknown> | null; error: string | null; audited?: boolean }>;
  writeAuditLog(entry: { actor_id: string; actor_role: string; action: string; target_table: string; target_id: string; details: Record<string, unknown> }): Promise<void>;
}

const VALID_ACCOM = new Set(["none", "lodging", "mess", "both"]);
const VALID_CATEGORY_IDS = new Set(["coding", "robotics", "design", "cultural", "gaming"]);

function cleanOptionalText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length > maxLen) return null;
  return trimmed;
}

function cleanMultilineText(value: unknown, minLen: number, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\r\n/g, "\n").trim();
  if (normalized.length < minLen || normalized.length > maxLen) return null;
  return normalized;
}

export function makeManageCompetitionsHandler(deps: ManageCompetitionsDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["GET", "PATCH"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const forbidden = requireRole(actor, ["admin", "super_admin"], corsHeaders);
    if (forbidden) return forbidden;
    const mfaDenied = requirePrivilegedMfa(actor, corsHeaders);
    if (mfaDenied) return mfaDenied;

    const rateLimited = await enforceRateLimit(
      deps.rateLimiter,
      `manage_comps:${actor.id}`,
      40,
      60,
      corsHeaders,
    );
    if (rateLimited) return rateLimited;

    if (req.method === "GET") {
      const cat = await deps.listCatalog();
      if (cat.error) return errorResponse(500, "FETCH_FAILED", "Could not fetch catalog.", corsHeaders);
      const payload: Record<string, unknown> = {
        competitions: cat.competitions,
        accommodation_plans: cat.accommodationPlans,
      };
      if (cat.pricingSettings !== undefined) {
        payload.pricing_settings = cat.pricingSettings;
      }
      if (cat.paymentSettings !== undefined) {
        payload.payment_settings = cat.paymentSettings;
      }
      return jsonResponse(payload, 200, corsHeaders);
    }

    const parsed = await parseJsonBody<Record<string, unknown>>(req);
    if (!parsed.ok) return errorResponse(parsed.status, "INVALID_JSON", parsed.message, corsHeaders);
    const body = parsed.data;

    if (body.target === "payment_settings") {
      if (actor.role !== "super_admin") {
        return errorResponse(403, "FORBIDDEN", "Only super_admin can update institutional bank account details.", corsHeaders);
      }
      if (!deps.updatePaymentSettings) {
        return errorResponse(500, "UNCONFIGURED", "Payment settings updater is not configured.", corsHeaders);
      }
      const bankName = cleanText(body.bank_name, 2, 120);
      const rawAccount = typeof body.account_number === "string"
        ? body.account_number.trim().replace(/\s+/g, "")
        : "";
      const rawIfsc = typeof body.ifsc_code === "string"
        ? body.ifsc_code.trim().replace(/\s+/g, "").toUpperCase()
        : "";

      if (!bankName) {
        return errorResponse(400, "VALIDATION_ERROR", "Bank Name must be 2 to 120 characters.", corsHeaders);
      }
      if (!/^\d{6,24}$/.test(rawAccount)) {
        return errorResponse(400, "VALIDATION_ERROR", "Account Number must be 6 to 24 numeric digits.", corsHeaders);
      }
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(rawIfsc)) {
        return errorResponse(400, "VALIDATION_ERROR", "IFSC Code must be a valid 11-character code (e.g. SBIN0001234).", corsHeaders);
      }

      const res = await deps.updatePaymentSettings(bankName, rawAccount, rawIfsc, actor.id);
      if (res.error) return errorResponse(400, "UPDATE_FAILED", res.error || "Could not update bank details.", corsHeaders);
      if (!res.audited) {
        await deps.writeAuditLog({
          actor_id: actor.id,
          actor_role: actor.role,
          action: "BANK_DETAILS_UPDATED",
          target_table: "payment_settings",
          target_id: "default",
          details: { bank_name: bankName, ifsc_code: rawIfsc, account_last4: rawAccount.slice(-4) },
        });
      }
      return jsonResponse({ payment_settings: res.data }, 200, corsHeaders);
    }

    if (body.target === "registration_status" || body.target === "portal_gates") {
      const gates: {
        registration_open?: boolean;
        signup_open?: boolean;
        signin_open?: boolean;
        prizes_visible?: boolean;
        registration_closes_at?: string | null;
      } = {};
      if (body.registration_open !== undefined) {
        if (typeof body.registration_open !== "boolean") {
          return errorResponse(400, "VALIDATION_ERROR", "registration_open must be a boolean.", corsHeaders);
        }
        gates.registration_open = body.registration_open;
      }
      if (body.signup_open !== undefined) {
        if (typeof body.signup_open !== "boolean") {
          return errorResponse(400, "VALIDATION_ERROR", "signup_open must be a boolean.", corsHeaders);
        }
        gates.signup_open = body.signup_open;
      }
      if (body.signin_open !== undefined) {
        if (typeof body.signin_open !== "boolean") {
          return errorResponse(400, "VALIDATION_ERROR", "signin_open must be a boolean.", corsHeaders);
        }
        gates.signin_open = body.signin_open;
      }
      if (body.prizes_visible !== undefined) {
        if (typeof body.prizes_visible !== "boolean") {
          return errorResponse(400, "VALIDATION_ERROR", "prizes_visible must be a boolean.", corsHeaders);
        }
        gates.prizes_visible = body.prizes_visible;
      }
      if (body.registration_closes_at !== undefined) {
        if (body.registration_closes_at === null || body.registration_closes_at === "") {
          gates.registration_closes_at = null;
        } else if (typeof body.registration_closes_at === "string") {
          const parsedMs = Date.parse(body.registration_closes_at.trim());
          if (Number.isNaN(parsedMs)) {
            return errorResponse(400, "VALIDATION_ERROR", "registration_closes_at must be a valid ISO timestamp or null.", corsHeaders);
          }
          gates.registration_closes_at = new Date(parsedMs).toISOString();
        } else {
          return errorResponse(400, "VALIDATION_ERROR", "registration_closes_at must be an ISO timestamp string or null.", corsHeaders);
        }
      }

      if (Object.keys(gates).length === 0) {
        return errorResponse(400, "VALIDATION_ERROR", "At least one portal gate field or closing date is required.", corsHeaders);
      }

      const res = deps.updatePortalGates
        ? await deps.updatePortalGates(gates, actor.id)
        : (gates.registration_open !== undefined && deps.updateRegistrationOpen)
          ? await deps.updateRegistrationOpen(gates.registration_open, actor.id)
          : null;

      if (!res) {
        return errorResponse(500, "UNCONFIGURED", "Portal gate updater is not configured.", corsHeaders);
      }
      if (res.error) {
        return errorResponse(400, "UPDATE_FAILED", "Could not update portal gates.", corsHeaders);
      }
      if (!res.audited) {
        await deps.writeAuditLog({
          actor_id: actor.id,
          actor_role: actor.role,
          action: "PORTAL_GATES_UPDATED",
          target_table: "pricing_settings",
          target_id: "default",
          details: gates,
        });
      }
      return jsonResponse({ pricing_settings: res.data }, 200, corsHeaders);
    }

    if (body.target === "pricing_settings") {
      if (actor.role !== "super_admin") {
        return errorResponse(403, "FORBIDDEN", "Only super_admin can modify team pass pricing.", corsHeaders);
      }
      if (!deps.updatePricingSettings) {
        return errorResponse(500, "UNCONFIGURED", "Pricing settings updater is not configured.", corsHeaders);
      }
      const firstFee = parseStrictInt(body.first_team_fee_inr, 0, 50000);
      const repeatFee = parseStrictInt(body.repeat_team_fee_inr, 0, 50000);
      if (firstFee === null || repeatFee === null) {
        return errorResponse(
          400,
          "VALIDATION_ERROR",
          "first_team_fee_inr and repeat_team_fee_inr must be integers between 0 and 50000.",
          corsHeaders,
        );
      }
      const res = await deps.updatePricingSettings(firstFee, repeatFee, actor.id);
      if (res.error) return errorResponse(400, "UPDATE_FAILED", "Could not update team pass pricing.", corsHeaders);
      if (!res.audited) {
        await deps.writeAuditLog({
          actor_id: actor.id,
          actor_role: actor.role,
          action: "TARIFF_UPDATED",
          target_table: "pricing_settings",
          target_id: "default",
          details: { first_team_fee_inr: firstFee, repeat_team_fee_inr: repeatFee },
        });
      }
      return jsonResponse({ pricing_settings: res.data }, 200, corsHeaders);
    }

    if (body.target === "accommodation") {
      if (actor.role !== "super_admin") {
        return errorResponse(403, "FORBIDDEN", "Only super_admin can modify accommodation tariffs.", corsHeaders);
      }
      const id = typeof body.id === "string" && VALID_ACCOM.has(body.id) ? body.id : null;
      if (!id) return errorResponse(400, "VALIDATION_ERROR", "Invalid accommodation plan ID.", corsHeaders);

      const updates: Record<string, unknown> = {};
      if (body.price_per_person_inr !== undefined) {
        const price = parseStrictInt(body.price_per_person_inr, 0, 10000);
        if (price === null) {
          return errorResponse(400, "VALIDATION_ERROR", "price_per_person_inr must be an integer 0..10000.", corsHeaders);
        }
        updates.price_per_person_inr = price;
      }
      if (typeof body.is_active === "boolean") updates.is_active = body.is_active;
      if (Object.keys(updates).length === 0) {
        return errorResponse(400, "VALIDATION_ERROR", "No valid fields provided.", corsHeaders);
      }

      const res = await deps.updateAccommodationPlan(id, updates, actor.id);
      if (res.error) return errorResponse(400, "UPDATE_FAILED", "Could not update accommodation plan.", corsHeaders);
      if (!res.audited) {
        await deps.writeAuditLog({
          actor_id: actor.id,
          actor_role: actor.role,
          action: "TARIFF_UPDATED",
          target_table: "accommodation_plans",
          target_id: id,
          details: updates,
        });
      }
      return jsonResponse({ accommodation_plan: res.data }, 200, corsHeaders);
    }

    // Competition update
    const compId = isValidCompetitionId(body.id) ? body.id.trim() : null;
    if (!compId) return errorResponse(400, "VALIDATION_ERROR", "Valid competition id is required.", corsHeaders);

    const updates: Record<string, unknown> = {};
    if (typeof body.is_active === "boolean") updates.is_active = body.is_active;
    if (typeof body.is_visible === "boolean") updates.is_visible = body.is_visible;
    if (body.title !== undefined) {
      const title = cleanText(body.title, 2, 160);
      if (!title) return errorResponse(400, "VALIDATION_ERROR", "Invalid title (2..160 chars).", corsHeaders);
      updates.title = title;
    }
    if (body.category !== undefined) {
      const category = cleanText(body.category, 2, 80);
      if (!category) return errorResponse(400, "VALIDATION_ERROR", "Invalid category (2..80 chars).", corsHeaders);
      updates.category = category;
    }
    if (body.category_id !== undefined) {
      const catId = typeof body.category_id === "string" ? body.category_id.trim() : "";
      if (!VALID_CATEGORY_IDS.has(catId)) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid category_id.", corsHeaders);
      }
      updates.category_id = catId;
    }
    if (body.description !== undefined) {
      const desc = cleanMultilineText(body.description, 5, 3000);
      if (!desc) return errorResponse(400, "VALIDATION_ERROR", "Invalid description (5..3000 chars).", corsHeaders);
      updates.description = desc;
    }
    if (body.min_team_size !== undefined) {
      const minSize = parseStrictInt(body.min_team_size, 1, MAX_TEAM_SIZE);
      if (minSize === null) {
        return errorResponse(400, "VALIDATION_ERROR", `min_team_size must be an integer 1..${MAX_TEAM_SIZE}.`, corsHeaders);
      }
      updates.min_team_size = minSize;
    }
    if (body.max_team_size !== undefined) {
      const maxSize = parseStrictInt(body.max_team_size, 1, MAX_TEAM_SIZE);
      if (maxSize === null) {
        return errorResponse(400, "VALIDATION_ERROR", `max_team_size must be an integer 1..${MAX_TEAM_SIZE}.`, corsHeaders);
      }
      updates.max_team_size = maxSize;
    }
    if (
      typeof updates.min_team_size === "number" &&
      typeof updates.max_team_size === "number" &&
      updates.max_team_size < updates.min_team_size
    ) {
      return errorResponse(400, "VALIDATION_ERROR", "max_team_size must be >= min_team_size.", corsHeaders);
    }
    if (body.prize_pool !== undefined) {
      const prizePool = cleanText(body.prize_pool, 1, 120);
      if (!prizePool) return errorResponse(400, "VALIDATION_ERROR", "Invalid prize_pool.", corsHeaders);
      updates.prize_pool = prizePool;
    }
    if (body.first_prize !== undefined) {
      const firstPrize = cleanOptionalText(body.first_prize, 160);
      if (firstPrize === null) return errorResponse(400, "VALIDATION_ERROR", "Invalid first_prize.", corsHeaders);
      updates.first_prize = firstPrize;
    }
    if (body.second_prize !== undefined) {
      const secondPrize = cleanOptionalText(body.second_prize, 160);
      if (secondPrize === null) return errorResponse(400, "VALIDATION_ERROR", "Invalid second_prize.", corsHeaders);
      updates.second_prize = secondPrize;
    }
    if (body.third_prize !== undefined) {
      const thirdPrize = cleanOptionalText(body.third_prize, 160);
      if (thirdPrize === null) return errorResponse(400, "VALIDATION_ERROR", "Invalid third_prize.", corsHeaders);
      updates.third_prize = thirdPrize;
    }
    if (body.venue !== undefined) {
      const v = cleanText(body.venue, 2, 160);
      if (!v) return errorResponse(400, "VALIDATION_ERROR", "Invalid venue.", corsHeaders);
      updates.venue = v;
    }
    if (body.event_date !== undefined) {
      const d = cleanText(body.event_date, 2, 80);
      if (!d) return errorResponse(400, "VALIDATION_ERROR", "Invalid event_date.", corsHeaders);
      updates.event_date = d;
    }
    if (body.event_time !== undefined) {
      const t = cleanText(body.event_time, 2, 40);
      if (!t) return errorResponse(400, "VALIDATION_ERROR", "Invalid event_time.", corsHeaders);
      updates.event_time = t;
    }
    if (body.coordinator !== undefined) {
      const coord = cleanOptionalText(body.coordinator, 160);
      if (coord === null) return errorResponse(400, "VALIDATION_ERROR", "Invalid coordinator.", corsHeaders);
      updates.coordinator = coord;
    }
    if (body.coordinator_phone !== undefined) {
      const coordPhone = cleanOptionalText(body.coordinator_phone, 80);
      if (coordPhone === null) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid coordinator_phone.", corsHeaders);
      }
      updates.coordinator_phone = coordPhone;
    }
    if (body.cover_img !== undefined) {
      const img = cleanOptionalText(body.cover_img, 500);
      if (img === null || (img.length > 0 && !/^(https?:\/\/|\/)/.test(img))) {
        return errorResponse(
          400,
          "VALIDATION_ERROR",
          "cover_img must be empty or start with http://, https://, or /.",
          corsHeaders,
        );
      }
      updates.cover_img = img;
    }
    if (body.faq_questions !== undefined || body.faq_answers !== undefined) {
      if (!Array.isArray(body.faq_questions) || !Array.isArray(body.faq_answers)) {
        return errorResponse(400, "VALIDATION_ERROR", "faq_questions and faq_answers must both be arrays.", corsHeaders);
      }
      if (body.faq_questions.length !== body.faq_answers.length || body.faq_questions.length > 15) {
        return errorResponse(
          400,
          "VALIDATION_ERROR",
          "faq_questions and faq_answers must have equal length (max 15).",
          corsHeaders,
        );
      }
      const cleanQuestions: string[] = [];
      const cleanAnswers: string[] = [];
      for (let i = 0; i < body.faq_questions.length; i++) {
        const q = cleanText(body.faq_questions[i], 2, 300);
        const a = cleanMultilineText(body.faq_answers[i], 2, 1500);
        if (!q || !a) {
          return errorResponse(
            400,
            "VALIDATION_ERROR",
            `FAQ item ${i + 1} must have non-empty question (2..300 chars) and answer (2..1500 chars).`,
            corsHeaders,
          );
        }
        cleanQuestions.push(q);
        cleanAnswers.push(a);
      }
      updates.faq_questions = cleanQuestions;
      updates.faq_answers = cleanAnswers;
    }

    // Fee modifications strictly restricted to super_admin
    if (body.fee_inr !== undefined || body.fee_type !== undefined) {
      if (actor.role !== "super_admin") {
        return errorResponse(403, "FORBIDDEN", "Only super_admin can modify competition fees.", corsHeaders);
      }
      if (body.fee_inr !== undefined) {
        const fee = parseStrictInt(body.fee_inr, 0, 25000);
        if (fee === null) {
          return errorResponse(400, "VALIDATION_ERROR", "fee_inr must be an integer 0..25000.", corsHeaders);
        }
        updates.fee_inr = fee;
      }
      if (body.fee_type !== undefined) {
        if (body.fee_type !== "per_member" && body.fee_type !== "per_team") {
          return errorResponse(400, "VALIDATION_ERROR", "fee_type must be per_member or per_team.", corsHeaders);
        }
        updates.fee_type = body.fee_type;
      }
    }

    if (Object.keys(updates).length === 0) {
      return errorResponse(400, "VALIDATION_ERROR", "No valid competition fields provided.", corsHeaders);
    }

    const res = await deps.updateCompetition(compId, updates, actor.id);
    if (res.error) return errorResponse(400, "UPDATE_FAILED", "Could not update competition record.", corsHeaders);

    if (!res.audited) {
      await deps.writeAuditLog({
        actor_id: actor.id,
        actor_role: actor.role,
        action: "COMPETITION_UPDATED",
        target_table: "competitions",
        target_id: compId,
        details: updates,
      });
    }
    return jsonResponse({ competition: res.data }, 200, corsHeaders);
  }, allowedOrigins);
}
