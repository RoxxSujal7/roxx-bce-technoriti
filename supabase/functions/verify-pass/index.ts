import { authenticateRequest, createSupabaseAuthLookup, requirePrivilegedMfa, requireRole } from "../_shared/auth.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, parseJsonBody } from "../_shared/http.ts";
import { createDbRateLimiter, enforceRateLimit } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { cleanText, isValidCompetitionId, isValidUuid } from "../_shared/validation.ts";

const PASS_CODE_RE = /^TR27-[0-9A-F]{10}$/;
const DAY_LABEL_RE = /^day([1-7])$/;
const ALLOWED_CHECKPOINTS = new Set(["gate", "mess", "hostel", "competition"]);

function formatStaySummary(accommodationId: unknown, days: unknown, planName: unknown): string {
  const id = String(accommodationId || "none").toLowerCase();
  if (id === "none") return "No Stay";
  const label = String(planName || id);
  const numDays = Math.max(1, Number(days || 1));
  return `${label} · ${numDays} ${numDays === 1 ? "Day" : "Days"}`;
}

function hasMessAccess(accommodationId: string): boolean {
  return accommodationId === "mess" || accommodationId === "both";
}

function hasHostelAccess(accommodationId: string): boolean {
  return accommodationId === "lodging" || accommodationId === "both";
}

function isLeaderStayPaid(mode: unknown, status: unknown): boolean {
  if (String(mode || "team").toLowerCase() !== "individual") return true;
  const norm = String(status ?? "").trim().toLowerCase();
  return norm === "verified" || norm === "not_required";
}

// deno-lint-ignore no-explicit-any
function extractArenas(regAny: any): Array<{ id: string; title: string; is_primary: boolean }> {
  if (Array.isArray(regAny.arenas) && regAny.arenas.length > 0) {
    // deno-lint-ignore no-explicit-any
    return regAny.arenas.map((a: any) => ({
      id: String(a.competition_id),
      title: String(a.competition?.title || a.competition_id),
      is_primary: Boolean(a.is_primary),
    }));
  }
  return [
    {
      id: String(regAny.primary_arena_id),
      title: String(regAny.primary_competition?.title || regAny.primary_arena_id),
      is_primary: true,
    },
  ];
}

// deno-lint-ignore no-explicit-any
async function getCoordinatorCompetitions(admin: any, coordinatorId: string): Promise<Set<string>> {
  const { data, error } = await admin
    .from("coordinator_assignments")
    .select("competition_id")
    .eq("coordinator_id", coordinatorId);
  if (error) {
    throw new Error("ASSIGNMENTS_ERR");
  }
  return new Set((data ?? []).map((r: { competition_id: unknown }) => String(r.competition_id)));
}

Deno.serve(createEdgeHandler(["POST"], async (req, corsHeaders) => {
  const admin = createServiceClient();
  const authLookup = createSupabaseAuthLookup(admin);
  const rateLimiter = createDbRateLimiter(admin);

  const authResult = await authenticateRequest(req, authLookup, corsHeaders);
  if (!authResult.ok) return authResult.response;
  const actor = authResult.actor;

  const forbidden = requireRole(actor, ["admin", "super_admin", "coordinator"], corsHeaders);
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

  const action =
    body.action === "checkin"
      ? "checkin"
      : body.action === "lookup"
        ? "lookup"
        : body.action === "list"
          ? "list"
          : null;
  if (!action) {
    return errorResponse(400, "VALIDATION_ERROR", "action must be 'lookup', 'checkin', or 'list'.", corsHeaders);
  }

  const isCoordinator = actor.role === "coordinator";
  let assignedCompIds = new Set<string>();
  if (isCoordinator) {
    try {
      assignedCompIds = await getCoordinatorCompetitions(admin, actor.id);
    } catch {
      return errorResponse(500, "DB_ERROR", "Failed to verify coordinator assignments.", corsHeaders);
    }
  }

  if (action === "list") {
    const reqCheckpoint = body.checkpoint != null ? cleanText(body.checkpoint, 1, 40)?.toLowerCase() ?? null : "gate";
    if (!reqCheckpoint || !ALLOWED_CHECKPOINTS.has(reqCheckpoint)) {
      return errorResponse(400, "VALIDATION_ERROR", "checkpoint must be one of: gate, mess, hostel, competition.", corsHeaders);
    }
    const effectiveCheckpoint = isCoordinator ? "competition" : reqCheckpoint;
    if (isCoordinator && reqCheckpoint !== "competition") {
      return errorResponse(403, "FORBIDDEN", "Coordinators can only view competition attendance.", corsHeaders);
    }

    const reqDay = body.day_label == null || String(body.day_label).trim() === "" ? null : cleanText(body.day_label, 1, 40)?.toLowerCase() ?? null;
    if (body.day_label != null && String(body.day_label).trim() !== "" && (!reqDay || !DAY_LABEL_RE.test(reqDay))) {
      return errorResponse(400, "VALIDATION_ERROR", "Invalid day_label (expected day1..day7).", corsHeaders);
    }
    if ((effectiveCheckpoint === "mess" || effectiveCheckpoint === "hostel") && !reqDay) {
      return errorResponse(400, "VALIDATION_ERROR", "day_label is required for mess/hostel.", corsHeaders);
    }

    const reqCompId = body.competition_id == null || String(body.competition_id).trim() === "" ? null : String(body.competition_id).trim();
    if (reqCompId !== null && !isValidCompetitionId(reqCompId)) {
      return errorResponse(400, "VALIDATION_ERROR", "Invalid competition_id.", corsHeaders);
    }
    if (isCoordinator && reqCompId !== null && !assignedCompIds.has(reqCompId)) {
      return errorResponse(403, "FORBIDDEN", "Competition is outside your coordinator assignment.", corsHeaders);
    }

    const PAGE_SIZE = 500;
    // deno-lint-ignore no-explicit-any
    const regsRaw: any[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data: page, error: regsErr } = await admin
        .from("registrations")
        .select(
          "id, pass_code, full_name, college, team_name, team_size, status, accommodation_id, accommodation_days, accommodation_payment_mode, leader_accommodation_payment_status, primary_arena_id, primary_competition:competitions!registrations_primary_arena_id_fkey(id, title), arenas:registration_arenas(competition_id, is_primary, competition:competitions(id, title)), members:registration_members(id, full_name, payment_status, accommodation_id, accommodation_days, accommodation_payment_status)",
        )
        .eq("status", "VERIFIED")
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (regsErr) {
        return errorResponse(500, "DB_ERROR", "Failed to load attendance list.", corsHeaders);
      }
      const chunk = Array.isArray(page) ? page : [];
      regsRaw.push(...chunk);
      if (chunk.length < PAGE_SIZE) break;
    }

    const CI_PAGE_SIZE = 1000;
    // deno-lint-ignore no-explicit-any
    const checkinsRaw: any[] = [];
    for (let offset = 0; ; offset += CI_PAGE_SIZE) {
      let checkinsQuery = admin
        .from("pass_checkins")
        .select("id, registration_id, registration_member_id, pass_code, checkpoint, day_label, competition_id, checked_in_at, staff:profiles!pass_checkins_checked_in_by_fkey(full_name)")
        .eq("checkpoint", effectiveCheckpoint)
        .order("id", { ascending: true })
        .range(offset, offset + CI_PAGE_SIZE - 1);

      if (reqDay) checkinsQuery = checkinsQuery.eq("day_label", reqDay);
      if (reqCompId) checkinsQuery = checkinsQuery.eq("competition_id", reqCompId);

      const { data: ciPage, error: ciErr } = await checkinsQuery;
      if (ciErr) {
        return errorResponse(500, "DB_ERROR", "Failed to load check-in records.", corsHeaders);
      }
      const ciChunk = Array.isArray(ciPage) ? ciPage : [];
      checkinsRaw.push(...ciChunk);
      if (ciChunk.length < CI_PAGE_SIZE) break;
    }

    const checkinMap = new Map<string, { checked_in_at: string; staff_name: string }>();
    for (const c of Array.isArray(checkinsRaw) ? checkinsRaw : []) {
      // deno-lint-ignore no-explicit-any
      const cAny = c as any;
      const k = `${cAny.registration_id}::${cAny.registration_member_id ?? ""}::${cAny.day_label ?? ""}::${cAny.competition_id ?? ""}`;
      if (!checkinMap.has(k)) {
        checkinMap.set(k, {
          checked_in_at: String(cAny.checked_in_at),
          staff_name: String(cAny.staff?.full_name || "Staff"),
        });
      }
    }

    const rows: Array<Record<string, unknown>> = [];
    // deno-lint-ignore no-explicit-any
    for (const r of Array.isArray(regsRaw) ? (regsRaw as any[]) : []) {
      const allArenas = extractArenas(r);
      const visibleArenas = isCoordinator ? allArenas.filter((a) => assignedCompIds.has(a.id)) : allArenas;
      if (isCoordinator && visibleArenas.length === 0) continue;

      const members = Array.isArray(r.members) ? r.members : [];
      const accomMode = String(r.accommodation_payment_mode || "team");
      const targetComps =
        effectiveCheckpoint === "competition"
          ? visibleArenas.filter((a) => !reqCompId || a.id === reqCompId)
          : [{ id: "", title: "" }];

      const persons = [
        {
          member_id: null as string | null,
          name: String(r.full_name || "Delegate"),
          role: Number(r.team_size || 1) > 1 ? "Team Leader" : "Solo Entry",
          accomId: String(r.accommodation_id || "none").toLowerCase(),
          accomDays: Math.max(1, Number(r.accommodation_days || 1)),
          stayVerified: isLeaderStayPaid(accomMode, r.leader_accommodation_payment_status),
        },
        // deno-lint-ignore no-explicit-any
        ...members
          // deno-lint-ignore no-explicit-any
          .filter((m: any) => String(m.payment_status || "") === "VERIFIED")
          // deno-lint-ignore no-explicit-any
          .map((m: any) => ({
            member_id: String(m.id) as string | null,
            name: String(m.full_name || "Team Member"),
            role: "Team Member",
            accomId: String(m.accommodation_id || "none").toLowerCase(),
            accomDays: Math.max(1, Number(m.accommodation_days || 1)),
            stayVerified:
              accomMode === "individual"
                ? String(m.accommodation_payment_status || "").toLowerCase() === "verified"
                : true,
          })),
      ];

      for (const p of persons) {
        if (effectiveCheckpoint === "mess" || effectiveCheckpoint === "hostel") {
          const okPlan = effectiveCheckpoint === "mess" ? hasMessAccess(p.accomId) : hasHostelAccess(p.accomId);
          if (!okPlan || !p.stayVerified) continue;
          const dayNum = Number(String(reqDay).replace("day", ""));
          if (dayNum > p.accomDays) continue;
          const dLabel = String(reqDay);
          const ci = checkinMap.get(`${r.id}::${p.member_id ?? ""}::${dLabel}::`);
          rows.push({
            pass_code: String(r.pass_code),
            holder_name: p.name,
            college: String(r.college || ""),
            role: p.role,
            checkpoint: effectiveCheckpoint,
            day_label: dLabel,
            competition_id: null,
            competition_title: "",
            checked_in: Boolean(ci),
            checked_in_at: ci?.checked_in_at ?? null,
            staff_name: ci?.staff_name ?? "",
          });
        } else if (effectiveCheckpoint === "competition") {
          for (const comp of targetComps) {
            const ci = checkinMap.get(`${r.id}::${p.member_id ?? ""}::::${comp.id}`);
            rows.push({
              pass_code: String(r.pass_code),
              holder_name: p.name,
              college: String(r.college || ""),
              role: p.role,
              checkpoint: "competition",
              day_label: null,
              competition_id: comp.id,
              competition_title: comp.title,
              checked_in: Boolean(ci),
              checked_in_at: ci?.checked_in_at ?? null,
              staff_name: ci?.staff_name ?? "",
            });
          }
        } else {
          const ci = checkinMap.get(`${r.id}::${p.member_id ?? ""}::::`);
          rows.push({
            pass_code: String(r.pass_code),
            holder_name: p.name,
            college: String(r.college || ""),
            role: p.role,
            checkpoint: "gate",
            day_label: null,
            competition_id: null,
            competition_title: "",
            checked_in: Boolean(ci),
            checked_in_at: ci?.checked_in_at ?? null,
            staff_name: ci?.staff_name ?? "",
          });
        }
      }
    }

    const expectedCount = rows.length;
    const checkedInCount = rows.filter((x) => Boolean(x.checked_in)).length;
    return jsonResponse(
      {
        ok: true,
        checkpoint: effectiveCheckpoint,
        expected_count: expectedCount,
        checked_in_count: checkedInCount,
        rows,
      },
      200,
      corsHeaders,
    );
  }

  const passCode = String(body.pass_code ?? "").trim().toUpperCase();
  if (!PASS_CODE_RE.test(passCode)) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid pass_code format (expected TR27-XXXXXXXXXX).", corsHeaders);
  }

  const rawCheckpoint = body.checkpoint != null ? cleanText(body.checkpoint, 1, 40)?.toLowerCase() ?? null : "gate";
  if (action === "checkin" && (!rawCheckpoint || !ALLOWED_CHECKPOINTS.has(rawCheckpoint))) {
    return errorResponse(400, "VALIDATION_ERROR", "checkpoint must be one of: gate, mess, hostel, competition.", corsHeaders);
  }
  const checkpoint = rawCheckpoint || "gate";

  if (action === "checkin" && isCoordinator && checkpoint !== "competition") {
    return errorResponse(403, "FORBIDDEN", "Coordinators can only check in for their assigned competitions.", corsHeaders);
  }

  const rawDayLabel =
    body.day_label == null || String(body.day_label).trim() === ""
      ? null
      : cleanText(body.day_label, 1, 40)?.toLowerCase() ?? null;
  if (body.day_label != null && String(body.day_label).trim() !== "" && (!rawDayLabel || !DAY_LABEL_RE.test(rawDayLabel))) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid day_label (expected day1..day7).", corsHeaders);
  }

  const rawCompId =
    body.competition_id == null || String(body.competition_id).trim() === ""
      ? null
      : String(body.competition_id).trim();
  if (rawCompId !== null && !isValidCompetitionId(rawCompId)) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid competition_id.", corsHeaders);
  }

  const rawMemberId =
    body.member_id == null || String(body.member_id).trim() === ""
      ? null
      : String(body.member_id).trim();
  if (rawMemberId !== null && !isValidUuid(rawMemberId)) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid member_id UUID.", corsHeaders);
  }

  // Fetch registration without PII (never phone, email, or UTR)
  const { data: reg, error: regErr } = await admin
    .from("registrations")
    .select(
      "id, pass_code, full_name, roll_number, college, team_name, team_size, status, accommodation_id, accommodation_days, accommodation_payment_mode, leader_accommodation_payment_status, primary_arena_id, primary_competition:competitions!registrations_primary_arena_id_fkey(id, title), accommodation_plan:accommodation_plans!registrations_accommodation_id_fkey(id, name), arenas:registration_arenas(competition_id, is_primary, competition:competitions(id, title))",
    )
    .eq("pass_code", passCode)
    .maybeSingle();

  if (regErr) {
    return errorResponse(500, "DB_ERROR", "Failed to look up pass.", corsHeaders);
  }
  if (!reg) {
    return errorResponse(404, "NOT_FOUND", "Pass not found.", corsHeaders);
  }

  // deno-lint-ignore no-explicit-any
  const regAny = reg as any;
  const allArenas = extractArenas(regAny);
  const visibleArenas = isCoordinator ? allArenas.filter((a) => assignedCompIds.has(a.id)) : allArenas;

  // Out-of-scope pass for coordinator returns the exact same generic response as not found
  if (isCoordinator && visibleArenas.length === 0) {
    return errorResponse(404, "NOT_FOUND", "Pass not found.", corsHeaders);
  }

  const [{ data: membersRaw, error: memErr }, { data: checkinsRaw, error: ciErr }] = await Promise.all([
    admin
      .from("registration_members")
      .select("id, full_name, roll_number, payment_status, accommodation_id, accommodation_days, accommodation_payment_status, joined_at")
      .eq("registration_id", reg.id)
      .order("joined_at", { ascending: true }),
    admin
      .from("pass_checkins")
      .select("id, registration_member_id, checkpoint, day_label, competition_id, checked_in_at, staff:profiles!pass_checkins_checked_in_by_fkey(full_name)")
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

  const sanitizeCheckins = (list = checkins) =>
    // deno-lint-ignore no-explicit-any
    (list as any[])
      .filter((c) => !isCoordinator || (c.checkpoint === "competition" && assignedCompIds.has(String(c.competition_id || ""))))
      .map((c) => ({
        id: String(c.id),
        registration_member_id: c.registration_member_id ? String(c.registration_member_id) : null,
        checkpoint: String(c.checkpoint),
        day_label: c.day_label ? String(c.day_label) : null,
        competition_id: c.competition_id ? String(c.competition_id) : null,
        checked_in_at: String(c.checked_in_at),
        staff_name: String(c.staff?.full_name || "Staff"),
      }));

  const findPersonCheckin = (
    memberId: string | null,
    cp: string,
    dayLabel: string | null,
    compId: string | null,
    cleanList: ReturnType<typeof sanitizeCheckins>,
  ) =>
    cleanList.find(
      (c) =>
        c.registration_member_id === memberId &&
        c.checkpoint === cp &&
        c.day_label === dayLabel &&
        c.competition_id === compId,
    ) ?? null;

  const accomMode = String(regAny.accommodation_payment_mode || "team");
  const leaderAccomId = String(regAny.accommodation_id || "none").toLowerCase();
  const leaderAccomDays = leaderAccomId === "none" ? 0 : Math.max(1, Number(regAny.accommodation_days || 1));
  const leaderVerified = regAny.status === "VERIFIED";
  const leaderStayVerified =
    leaderVerified && isLeaderStayPaid(accomMode, regAny.leader_accommodation_payment_status);

  const buildPersonRows = (
    memberId: string | null,
    passOk: boolean,
    stayOk: boolean,
    accomId: string,
    accomDays: number,
    cleanList: ReturnType<typeof sanitizeCheckins>,
  ) => {
    const cpRows: Array<Record<string, unknown>> = [];
    if (!isCoordinator) {
      const gateCi = findPersonCheckin(memberId, "gate", null, null, cleanList);
      cpRows.push({
        key: "gate",
        checkpoint: "gate",
        day_label: null,
        competition_id: null,
        label: "Gate Entry",
        allowed: passOk,
        already_checked_in: Boolean(gateCi),
        checked_in_at: gateCi?.checked_in_at ?? null,
        staff_name: gateCi?.staff_name ?? null,
        status: !passOk ? "not_verified" : gateCi ? "already_checked_in" : "valid",
      });
    }

    for (const arena of visibleArenas) {
      const compCi = findPersonCheckin(memberId, "competition", null, arena.id, cleanList);
      cpRows.push({
        key: `competition:${arena.id}`,
        checkpoint: "competition",
        day_label: null,
        competition_id: arena.id,
        label: arena.title,
        allowed: passOk,
        already_checked_in: Boolean(compCi),
        checked_in_at: compCi?.checked_in_at ?? null,
        staff_name: compCi?.staff_name ?? null,
        status: !passOk ? "not_verified" : compCi ? "already_checked_in" : "valid",
      });
    }

    if (!isCoordinator) {
      if (hasMessAccess(accomId)) {
        for (let d = 1; d <= accomDays; d += 1) {
          const dl = `day${d}`;
          const ci = findPersonCheckin(memberId, "mess", dl, null, cleanList);
          cpRows.push({
            key: `mess:${dl}`,
            checkpoint: "mess",
            day_label: dl,
            competition_id: null,
            label: `Mess · Day ${d}`,
            allowed: stayOk,
            already_checked_in: Boolean(ci),
            checked_in_at: ci?.checked_in_at ?? null,
            staff_name: ci?.staff_name ?? null,
            status: !stayOk ? "not_verified" : ci ? "already_checked_in" : "valid",
          });
        }
      }
      if (hasHostelAccess(accomId)) {
        for (let d = 1; d <= accomDays; d += 1) {
          const dl = `day${d}`;
          const ci = findPersonCheckin(memberId, "hostel", dl, null, cleanList);
          cpRows.push({
            key: `hostel:${dl}`,
            checkpoint: "hostel",
            day_label: dl,
            competition_id: null,
            label: `Hostel · Day ${d}`,
            allowed: stayOk,
            already_checked_in: Boolean(ci),
            checked_in_at: ci?.checked_in_at ?? null,
            staff_name: ci?.staff_name ?? null,
            status: !stayOk ? "not_verified" : ci ? "already_checked_in" : "valid",
          });
        }
      }
    }
    return cpRows;
  };

  const buildSummary = (list = checkins) => {
    const cleanList = sanitizeCheckins(list);
    const leaderGateCi = findPersonCheckin(null, "gate", null, null, cleanList);
    const leader = {
      member_id: null as string | null,
      full_name: String(regAny.full_name || "Delegate"),
      roll_number: String(regAny.roll_number || ""),
      role: Number(regAny.team_size || 1) > 1 ? "Team Leader" : "Solo Entry",
      verified: leaderVerified,
      ...(isCoordinator ? {} : { stay_verified: leaderStayVerified }),
      already_checked_in: Boolean(leaderGateCi),
      checked_in_at: leaderGateCi?.checked_in_at ?? null,
      checkpoints: buildPersonRows(null, leaderVerified, leaderStayVerified, leaderAccomId, leaderAccomDays, cleanList),
    };

    const memberEntries = membersList.map((m) => {
      const mId = String(m.id);
      const mPassOk = String(m.payment_status || "") === "VERIFIED";
      const mAccomId = String(m.accommodation_id || "none").toLowerCase();
      const mAccomDays = mAccomId === "none" ? 0 : Math.max(1, Number(m.accommodation_days || 1));
      const mStayOk =
        mPassOk &&
        (accomMode !== "individual" || String(m.accommodation_payment_status || "").toLowerCase() === "verified");
      const mGateCi = findPersonCheckin(mId, "gate", null, null, cleanList);
      return {
        member_id: mId as string | null,
        full_name: String(m.full_name || "Team Member"),
        roll_number: String(m.roll_number || ""),
        role: "Team Member",
        verified: mPassOk,
        ...(isCoordinator ? {} : { stay_verified: mStayOk }),
        already_checked_in: Boolean(mGateCi),
        checked_in_at: mGateCi?.checked_in_at ?? null,
        checkpoints: buildPersonRows(mId, mPassOk, mStayOk, mAccomId, mAccomDays, cleanList),
      };
    });

    return {
      pass_code: String(regAny.pass_code),
      holder_name: String(regAny.full_name || "Delegate"),
      college: String(regAny.college || ""),
      role: Number(regAny.team_size || 1) > 1 ? "Team Leader" : "Solo Entry",
      team_name: String(regAny.team_name || ""),
      team_size: Number(regAny.team_size || 1),
      arenas: visibleArenas,
      stay_summary: isCoordinator
        ? null
        : formatStaySummary(regAny.accommodation_id, regAny.accommodation_days, regAny.accommodation_plan?.name),
      payment_status: String(regAny.status || "PENDING_PAYMENT"),
      verified: leaderVerified,
      people: [leader, ...memberEntries],
      checkins: cleanList,
    };
  };

  if (action === "lookup") {
    return jsonResponse({ ok: true, ...buildSummary() }, 200, corsHeaders);
  }

  // Validate target checkpoint params for checkin
  if (checkpoint === "competition") {
    if (isCoordinator) {
      if (!rawCompId || !visibleArenas.some((a) => a.id === rawCompId)) {
        return errorResponse(404, "NOT_FOUND", "Pass not found.", corsHeaders);
      }
    } else if (!rawCompId || !allArenas.some((a) => a.id === rawCompId)) {
      return errorResponse(400, "VALIDATION_ERROR", "competition_id does not belong to this registration.", corsHeaders);
    }
    if (rawDayLabel !== null) {
      return errorResponse(400, "VALIDATION_ERROR", "day_label is not valid for competition checkpoint.", corsHeaders);
    }
  } else if (checkpoint === "gate") {
    if (rawCompId !== null || rawDayLabel !== null) {
      return errorResponse(400, "VALIDATION_ERROR", "gate checkpoint does not accept day_label or competition_id.", corsHeaders);
    }
  } else {
    // mess or hostel
    if (rawCompId !== null) {
      return errorResponse(400, "VALIDATION_ERROR", "competition_id is not valid for mess/hostel checkpoint.", corsHeaders);
    }
    if (!rawDayLabel || !DAY_LABEL_RE.test(rawDayLabel)) {
      return errorResponse(400, "VALIDATION_ERROR", "Valid day_label (day1..day7) is required.", corsHeaders);
    }
  }

  const targetMember = rawMemberId !== null ? membersList.find((m) => String(m.id) === rawMemberId) ?? null : null;
  const targetPassOk = rawMemberId !== null ? String(targetMember?.payment_status || "") === "VERIFIED" : leaderVerified;
  const targetAccomId =
    rawMemberId !== null ? String(targetMember?.accommodation_id || "none").toLowerCase() : leaderAccomId;
  const targetAccomDays =
    targetAccomId === "none"
      ? 0
      : Math.max(1, Number((rawMemberId !== null ? targetMember?.accommodation_days : regAny.accommodation_days) || 1));
  const targetStayOk =
    targetPassOk &&
    (rawMemberId !== null
      ? accomMode !== "individual" ||
        String(targetMember?.accommodation_payment_status || "").toLowerCase() === "verified"
      : isLeaderStayPaid(accomMode, regAny.leader_accommodation_payment_status));

  if (checkpoint === "mess" || checkpoint === "hostel") {
    const planOk = checkpoint === "mess" ? hasMessAccess(targetAccomId) : hasHostelAccess(targetAccomId);
    const dayNum = Number(String(rawDayLabel).replace("day", ""));
    if (!planOk || dayNum < 1 || dayNum > targetAccomDays) {
      return errorResponse(400, "VALIDATION_ERROR", "Requested stay day/checkpoint is not part of this person's plan.", corsHeaders);
    }
  }

  const isEligible = checkpoint === "mess" || checkpoint === "hostel" ? targetStayOk : targetPassOk;
  if (!isEligible) {
    return jsonResponse({ ok: false, checked_in: false, status: "not verified", ...buildSummary() }, 200, corsHeaders);
  }

  const cleanBefore = sanitizeCheckins(checkins);
  const existing = findPersonCheckin(rawMemberId, checkpoint, rawDayLabel, rawCompId, cleanBefore);
  if (existing) {
    return jsonResponse(
      { ok: false, checked_in: false, status: `already checked in at ${existing.checked_in_at}`, ...buildSummary() },
      200,
      corsHeaders,
    );
  }

  const { data: inserted, error: insErr } = await admin
    .from("pass_checkins")
    .insert({
      registration_id: regAny.id,
      registration_member_id: rawMemberId,
      pass_code: String(regAny.pass_code),
      checkpoint,
      day_label: rawDayLabel,
      competition_id: rawCompId,
      checked_in_by: actor.id,
    })
    .select("id, registration_member_id, checkpoint, day_label, competition_id, checked_in_at, staff:profiles!pass_checkins_checked_in_by_fkey(full_name)")
    .single();

  if (insErr) {
    if (insErr.code === "23505") {
      let existingQuery = admin
        .from("pass_checkins")
        .select("id, registration_member_id, checkpoint, day_label, competition_id, checked_in_at")
        .eq("registration_id", regAny.id)
        .eq("checkpoint", checkpoint)
        .order("checked_in_at", { ascending: false })
        .limit(1);
      existingQuery = rawMemberId ? existingQuery.eq("registration_member_id", rawMemberId) : existingQuery.is("registration_member_id", null);
      existingQuery = rawDayLabel ? existingQuery.eq("day_label", rawDayLabel) : existingQuery.is("day_label", null);
      existingQuery = rawCompId ? existingQuery.eq("competition_id", rawCompId) : existingQuery.is("competition_id", null);
      const { data: existingRow } = await existingQuery.maybeSingle();

      const { data: refetched, error: refetchErr } = await admin
        .from("pass_checkins")
        .select("id, registration_member_id, checkpoint, day_label, competition_id, checked_in_at, staff:profiles!pass_checkins_checked_in_by_fkey(full_name)")
        .eq("registration_id", regAny.id)
        .order("checked_in_at", { ascending: false });
      if (refetchErr) {
        return errorResponse(500, "DB_ERROR", "Failed to fetch check-in history.", corsHeaders);
      }
      const fresh = Array.isArray(refetched) ? refetched : checkins;
      return jsonResponse(
        {
          ok: false,
          checked_in: false,
          status: `already checked in at ${existingRow?.checked_in_at ?? "earlier"}`,
          ...buildSummary(fresh),
        },
        200,
        corsHeaders,
      );
    }
    return errorResponse(500, "DB_ERROR", "Failed to record check-in.", corsHeaders);
  }

  checkins = [inserted, ...checkins];
  return jsonResponse({ ok: true, checked_in: true, status: "checked in", ...buildSummary(checkins) }, 200, corsHeaders);
}));
