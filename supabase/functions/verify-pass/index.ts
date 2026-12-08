import { authenticateRequest, createSupabaseAuthLookup, requirePrivilegedMfa, requireRole } from "../_shared/auth.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, parseJsonBody } from "../_shared/http.ts";
import { createDbRateLimiter, enforceRateLimit } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { cleanText } from "../_shared/validation.ts";

const PASS_CODE_RE = /^TR27-[0-9A-F]{10}$/;

function formatStaySummary(accommodationId: unknown, days: unknown, planName: unknown): string {
  const id = String(accommodationId || "none").toLowerCase();
  if (id === "none") return "No Stay";
  const label = String(planName || id);
  const numDays = Math.max(1, Number(days || 1));
  return `${label} · ${numDays} ${numDays === 1 ? "Day" : "Days"}`;
}

Deno.serve(createEdgeHandler(["POST"], async (req, corsHeaders) => {
  const admin = createServiceClient();
  const authLookup = createSupabaseAuthLookup(admin);
  const rateLimiter = createDbRateLimiter(admin);

  const authResult = await authenticateRequest(req, authLookup, corsHeaders);
  if (!authResult.ok) return authResult.response;
  const actor = authResult.actor;

  const forbidden = requireRole(actor, ["admin", "super_admin"], corsHeaders);
  if (forbidden) return forbidden;
  const mfaDenied = requirePrivilegedMfa(actor, corsHeaders);
  if (mfaDenied) return mfaDenied;

  const rateLimited = await enforceRateLimit(rateLimiter, `verify_pass:${actor.id}`, 120, 60, corsHeaders);
  if (rateLimited) return rateLimited;

  const parsed = await parseJsonBody<Record<string, unknown>>(req);
  if (!parsed.ok) {
    return errorResponse(parsed.status, "INVALID_JSON", parsed.message, corsHeaders);
  }
  const body = parsed.data;

  const passCode = String(body.pass_code ?? "").trim().toUpperCase();
  if (!PASS_CODE_RE.test(passCode)) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid pass_code format (expected TR27-XXXXXXXXXX).", corsHeaders);
  }

  const action = body.action === "checkin" ? "checkin" : body.action === "lookup" ? "lookup" : null;
  if (!action) {
    return errorResponse(400, "VALIDATION_ERROR", "action must be 'lookup' or 'checkin'.", corsHeaders);
  }

  const checkpoint = body.checkpoint != null ? cleanText(body.checkpoint, 1, 40) : "gate";
  if (!checkpoint) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid checkpoint (1-40 chars).", corsHeaders);
  }

  const rawDayLabel = body.day_label == null || String(body.day_label).trim() === "" ? null : cleanText(body.day_label, 1, 40);
  if (body.day_label != null && String(body.day_label).trim() !== "" && !rawDayLabel) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid day_label (1-40 chars).", corsHeaders);
  }

  // Fetch registration without PII (no phone, email, or UTR)
  const { data: reg, error: regErr } = await admin
    .from("registrations")
    .select(
      "id, pass_code, full_name, college, team_name, team_size, status, accommodation_id, accommodation_days, primary_arena_id, primary_competition:competitions!registrations_primary_arena_id_fkey(id, title), accommodation_plan:accommodation_plans!registrations_accommodation_id_fkey(id, name), arenas:registration_arenas(competition_id, is_primary, competition:competitions(id, title))",
    )
    .eq("pass_code", passCode)
    .maybeSingle();

  if (regErr) {
    return errorResponse(500, "DB_ERROR", "Failed to look up pass.", corsHeaders);
  }
  if (!reg) {
    return errorResponse(404, "NOT_FOUND", "Pass not found.", corsHeaders);
  }

  const { data: checkinsRaw, error: ciErr } = await admin
    .from("pass_checkins")
    .select("id, checkpoint, day_label, checked_in_at")
    .eq("registration_id", reg.id)
    .order("checked_in_at", { ascending: false });

  if (ciErr) {
    return errorResponse(500, "DB_ERROR", "Failed to fetch check-in history.", corsHeaders);
  }

  const checkins = Array.isArray(checkinsRaw) ? checkinsRaw : [];
  const matchingCheckin = checkins.find(
    (c) => c.checkpoint === checkpoint && (c.day_label ?? null) === rawDayLabel,
  ) ?? null;

  // deno-lint-ignore no-explicit-any
  const regAny = reg as any;
  const arenasList = Array.isArray(regAny.arenas) && regAny.arenas.length > 0
    // deno-lint-ignore no-explicit-any
    ? regAny.arenas.map((a: any) => ({
        id: String(a.competition_id),
        title: String(a.competition?.title || a.competition_id),
        is_primary: Boolean(a.is_primary),
      }))
    : [
        {
          id: String(regAny.primary_arena_id),
          title: String(regAny.primary_competition?.title || regAny.primary_arena_id),
          is_primary: true,
        },
      ];

  const passSummary = {
    pass_code: String(regAny.pass_code),
    holder_name: String(regAny.full_name || "Delegate"),
    college: String(regAny.college || ""),
    role: Number(regAny.team_size || 1) > 1 ? "Team Leader" : "Solo Entry",
    team_name: String(regAny.team_name || ""),
    team_size: Number(regAny.team_size || 1),
    arenas: arenasList,
    stay_summary: formatStaySummary(regAny.accommodation_id, regAny.accommodation_days, regAny.accommodation_plan?.name),
    payment_status: String(regAny.status || "PENDING_PAYMENT"),
    verified: regAny.status === "VERIFIED",
    checkins,
    already_checked_in: Boolean(matchingCheckin),
    checked_in_at: matchingCheckin?.checked_in_at ?? null,
  };

  if (action === "lookup") {
    return jsonResponse({ ok: true, ...passSummary }, 200, corsHeaders);
  }

  if (regAny.status !== "VERIFIED") {
    return jsonResponse({
      ok: false,
      checked_in: false,
      status: "not verified",
      ...passSummary,
    }, 200, corsHeaders);
  }

  if (matchingCheckin) {
    return jsonResponse({
      ok: false,
      checked_in: false,
      status: `already checked in at ${matchingCheckin.checked_in_at}`,
      ...passSummary,
    }, 200, corsHeaders);
  }

  const { data: inserted, error: insErr } = await admin
    .from("pass_checkins")
    .insert({
      registration_id: regAny.id,
      pass_code: String(regAny.pass_code),
      checkpoint,
      day_label: rawDayLabel,
      checked_in_by: actor.id,
    })
    .select("id, checkpoint, day_label, checked_in_at")
    .single();

  if (insErr) {
    if (insErr.code === "23505") {
      const { data: existing } = await admin
        .from("pass_checkins")
        .select("id, checkpoint, day_label, checked_in_at")
        .eq("registration_id", regAny.id)
        .eq("checkpoint", checkpoint)
        .order("checked_in_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return jsonResponse({
        ok: false,
        checked_in: false,
        status: `already checked in at ${existing?.checked_in_at ?? "earlier"}`,
        ...passSummary,
        already_checked_in: true,
        checked_in_at: existing?.checked_in_at ?? null,
      }, 200, corsHeaders);
    }
    return errorResponse(500, "DB_ERROR", "Failed to record check-in.", corsHeaders);
  }

  const updatedCheckins = [inserted, ...checkins];
  return jsonResponse({
    ok: true,
    checked_in: true,
    status: "checked in",
    checkin: inserted,
    ...passSummary,
    checkins: updatedCheckins,
    already_checked_in: true,
    checked_in_at: inserted.checked_in_at,
  }, 200, corsHeaders);
}));
