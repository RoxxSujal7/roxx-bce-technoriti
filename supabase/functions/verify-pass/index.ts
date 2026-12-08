import { authenticateRequest, createSupabaseAuthLookup, requirePrivilegedMfa, requireRole } from "../_shared/auth.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, parseJsonBody } from "../_shared/http.ts";
import { createDbRateLimiter, enforceRateLimit } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { cleanText, isValidUuid } from "../_shared/validation.ts";

const PASS_CODE_RE = /^TR27-[0-9A-F]{10}$/;
const ALLOWED_CHECKPOINTS = new Set(["gate", "mess", "hostel"]);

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

  const rawCheckpoint = body.checkpoint != null ? cleanText(body.checkpoint, 1, 40)?.toLowerCase() ?? null : "gate";
  if (!rawCheckpoint || !ALLOWED_CHECKPOINTS.has(rawCheckpoint)) {
    return errorResponse(400, "VALIDATION_ERROR", "checkpoint must be one of: gate, mess, hostel.", corsHeaders);
  }
  const checkpoint = rawCheckpoint;

  const rawDayLabel = body.day_label == null || String(body.day_label).trim() === "" ? null : cleanText(body.day_label, 1, 40);
  if (body.day_label != null && String(body.day_label).trim() !== "" && !rawDayLabel) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid day_label (1-40 chars).", corsHeaders);
  }

  const rawMemberId = body.member_id == null || String(body.member_id).trim() === "" ? null : String(body.member_id).trim();
  if (rawMemberId !== null && !isValidUuid(rawMemberId)) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid member_id UUID.", corsHeaders);
  }

  // Fetch registration without PII (never phone, email, or UTR)
  const { data: reg, error: regErr } = await admin
    .from("registrations")
    .select(
      "id, pass_code, full_name, roll_number, college, team_name, team_size, status, accommodation_id, accommodation_days, primary_arena_id, primary_competition:competitions!registrations_primary_arena_id_fkey(id, title), accommodation_plan:accommodation_plans!registrations_accommodation_id_fkey(id, name), arenas:registration_arenas(competition_id, is_primary, competition:competitions(id, title))",
    )
    .eq("pass_code", passCode)
    .maybeSingle();

  if (regErr) {
    return errorResponse(500, "DB_ERROR", "Failed to look up pass.", corsHeaders);
  }
  if (!reg) {
    return errorResponse(404, "NOT_FOUND", "Pass not found.", corsHeaders);
  }

  const [{ data: membersRaw, error: memErr }, { data: checkinsRaw, error: ciErr }] = await Promise.all([
    admin
      .from("registration_members")
      .select("id, full_name, roll_number, payment_status, joined_at")
      .eq("registration_id", reg.id)
      .order("joined_at", { ascending: true }),
    admin
      .from("pass_checkins")
      .select("id, registration_member_id, checkpoint, day_label, checked_in_at")
      .eq("registration_id", reg.id)
      .order("checked_in_at", { ascending: false }),
  ]);

  if (memErr || ciErr) {
    return errorResponse(500, "DB_ERROR", "Failed to fetch pass details.", corsHeaders);
  }

  const membersList = Array.isArray(membersRaw) ? membersRaw : [];
  let checkins = Array.isArray(checkinsRaw) ? checkinsRaw : [];

  if (rawMemberId !== null && !membersList.some((m) => String(m.id) === rawMemberId)) {
    return errorResponse(400, "VALIDATION_ERROR", "member_id does not belong to this registration.", corsHeaders);
  }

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

  const findCheckin = (memberId: string | null, list = checkins) =>
    list.find(
      (c) =>
        (c.registration_member_id ?? null) === memberId &&
        c.checkpoint === checkpoint &&
        (c.day_label ?? null) === rawDayLabel,
    ) ?? null;

  const buildPeople = (list = checkins) => {
    const leaderCheckin = findCheckin(null, list);
    const leader = {
      member_id: null as string | null,
      full_name: String(regAny.full_name || "Delegate"),
      roll_number: String(regAny.roll_number || ""),
      role: Number(regAny.team_size || 1) > 1 ? "Team Leader" : "Solo Entry",
      verified: regAny.status === "VERIFIED",
      already_checked_in: Boolean(leaderCheckin),
      checked_in_at: leaderCheckin?.checked_in_at ?? null,
    };
    const memberEntries = membersList.map((m) => {
      const mId = String(m.id);
      const mCheckin = findCheckin(mId, list);
      return {
        member_id: mId as string | null,
        full_name: String(m.full_name || "Team Member"),
        roll_number: String(m.roll_number || ""),
        role: "Team Member",
        verified: String(m.payment_status || "") === "VERIFIED",
        already_checked_in: Boolean(mCheckin),
        checked_in_at: mCheckin?.checked_in_at ?? null,
      };
    });
    return [leader, ...memberEntries];
  };

  const buildSummary = (list = checkins, targetMemberId: string | null = rawMemberId) => {
    const targetCheckin = findCheckin(targetMemberId, list);
    return {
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
      people: buildPeople(list),
      checkins: list,
      already_checked_in: Boolean(targetCheckin),
      checked_in_at: targetCheckin?.checked_in_at ?? null,
    };
  };

  if (action === "lookup") {
    return jsonResponse({ ok: true, ...buildSummary() }, 200, corsHeaders);
  }

  const targetMember = rawMemberId !== null
    ? membersList.find((m) => String(m.id) === rawMemberId) ?? null
    : null;
  const targetVerified = rawMemberId !== null
    ? String(targetMember?.payment_status || "") === "VERIFIED"
    : regAny.status === "VERIFIED";

  if (!targetVerified) {
    return jsonResponse({
      ok: false,
      checked_in: false,
      status: "not verified",
      ...buildSummary(),
    }, 200, corsHeaders);
  }

  const existingForPerson = findCheckin(rawMemberId);
  if (existingForPerson) {
    return jsonResponse({
      ok: false,
      checked_in: false,
      status: `already checked in at ${existingForPerson.checked_in_at}`,
      ...buildSummary(),
    }, 200, corsHeaders);
  }

  const { data: inserted, error: insErr } = await admin
    .from("pass_checkins")
    .insert({
      registration_id: regAny.id,
      registration_member_id: rawMemberId,
      pass_code: String(regAny.pass_code),
      checkpoint,
      day_label: rawDayLabel,
      checked_in_by: actor.id,
    })
    .select("id, registration_member_id, checkpoint, day_label, checked_in_at")
    .single();

  if (insErr) {
    if (insErr.code === "23505") {
      let existingQuery = admin
        .from("pass_checkins")
        .select("id, registration_member_id, checkpoint, day_label, checked_in_at")
        .eq("registration_id", regAny.id)
        .eq("checkpoint", checkpoint)
        .order("checked_in_at", { ascending: false })
        .limit(1);
      existingQuery = rawMemberId
        ? existingQuery.eq("registration_member_id", rawMemberId)
        : existingQuery.is("registration_member_id", null);
      existingQuery = rawDayLabel
        ? existingQuery.eq("day_label", rawDayLabel)
        : existingQuery.is("day_label", null);
      const { data: existing } = await existingQuery.maybeSingle();

      const { data: refetched, error: refetchErr } = await admin
        .from("pass_checkins")
        .select("id, registration_member_id, checkpoint, day_label, checked_in_at")
        .eq("registration_id", regAny.id)
        .order("checked_in_at", { ascending: false });
      if (refetchErr) {
        return errorResponse(500, "DB_ERROR", "Failed to fetch check-in history.", corsHeaders);
      }
      const freshCheckins = Array.isArray(refetched) ? refetched : checkins;
      return jsonResponse({
        ok: false,
        checked_in: false,
        status: `already checked in at ${existing?.checked_in_at ?? "earlier"}`,
        ...buildSummary(freshCheckins, rawMemberId),
      }, 200, corsHeaders);
    }
    return errorResponse(500, "DB_ERROR", "Failed to record check-in.", corsHeaders);
  }

  checkins = [inserted, ...checkins];
  return jsonResponse({
    ok: true,
    checked_in: true,
    status: "checked in",
    checkin: inserted,
    ...buildSummary(checkins, rawMemberId),
  }, 200, corsHeaders);
}));
