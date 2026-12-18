import { authenticateRequest, requirePrivilegedMfa, requireRole, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, logSecurityEvent, parseJsonBody } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";
import { cleanText, isValidCompetitionId, isValidUuid } from "../_shared/validation.ts";

const PASS_CODE_RE = /^TR27-[0-9A-F]{10}$/;
const DAY_LABEL_RE = /^day([1-7])$/;
const ALLOWED_CHECKPOINTS = new Set(["gate", "mess", "hostel", "competition"]);

export interface VerifyPassDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  getCoordinatorCompetitions(coordinatorId: string): Promise<string[]>;
  fetchVerifiedRegistrationsBatch(
    offset: number,
    limit: number,
  ): Promise<{ rows: Record<string, unknown>[]; error: boolean }>;
  fetchPassCheckinsBatch(params: {
    checkpoint: string;
    dayLabel: string | null;
    competitionId: string | null;
    offset: number;
    limit: number;
  }): Promise<{ rows: Record<string, unknown>[]; error: boolean }>;
  lookupRegistrationByPassCode(
    passCode: string,
  ): Promise<{ data: Record<string, unknown> | null; error: boolean }>;
  fetchRegistrationMembers(
    registrationId: string,
  ): Promise<{ rows: Record<string, unknown>[]; error: boolean }>;
  fetchRegistrationCheckins(
    registrationId: string,
  ): Promise<{ rows: Record<string, unknown>[]; error: boolean }>;
  insertPassCheckin(row: {
    registration_id: string;
    registration_member_id: string | null;
    pass_code: string;
    checkpoint: string;
    day_label: string | null;
    competition_id: string | null;
    checked_in_by: string;
  }): Promise<{ data: Record<string, unknown> | null; conflict: boolean; error: boolean }>;
  findExistingPassCheckin(params: {
    registrationId: string;
    memberId: string | null;
    checkpoint: string;
    dayLabel: string | null;
    competitionId: string | null;
  }): Promise<{ checked_in_at: string | null }>;
  sendTelegramRequest?: typeof fetch;
}

function readOptionalString(value: unknown): { ok: true; value: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false };
  const trimmed = value.trim();
  return { ok: true, value: trimmed === "" ? null : trimmed };
}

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

function isIndividualStayPaid(mode: unknown, status: unknown): boolean {
  if (String(mode || "team").toLowerCase() !== "individual") return true;
  const norm = String(status ?? "").trim().toLowerCase();
  // 'not_required' applies when stay fees are bundled into the verified pass/join payment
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

export function makeVerifyPassHandler(
  deps: VerifyPassDeps,
  allowedOriginsOverride?: string[],
): (req: Request) => Promise<Response> {
  return createEdgeHandler(["POST"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const forbidden = requireRole(actor, ["admin", "super_admin", "coordinator", "gate_staff"], corsHeaders);
    if (forbidden) return forbidden;
    const mfaDenied = requirePrivilegedMfa(actor, corsHeaders);
    if (mfaDenied) return mfaDenied;

    const rateLimited = await enforceRateLimit(deps.rateLimiter, `verify_pass:${actor.id}`, 120, 60, corsHeaders);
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
    const isGateStaff = actor.role === "gate_staff";
    let assignedCompIds = new Set<string>();
    if (isCoordinator) {
      try {
        assignedCompIds = new Set(await deps.getCoordinatorCompetitions(actor.id));
      } catch {
        return errorResponse(500, "DB_ERROR", "Failed to verify coordinator assignments.", corsHeaders);
      }
    }

    if (action === "list") {
      if (isGateStaff) {
        return errorResponse(403, "FORBIDDEN", "You do not have permission to perform this action.", corsHeaders);
      }

      const reqCheckpoint = body.checkpoint != null ? cleanText(body.checkpoint, 1, 40)?.toLowerCase() ?? null : "gate";
      if (!reqCheckpoint || !ALLOWED_CHECKPOINTS.has(reqCheckpoint)) {
        return errorResponse(400, "VALIDATION_ERROR", "checkpoint must be one of: gate, mess, hostel, competition.", corsHeaders);
      }
      const effectiveCheckpoint = isCoordinator ? "competition" : reqCheckpoint;
      if (isCoordinator && reqCheckpoint !== "competition") {
        return errorResponse(403, "FORBIDDEN", "Coordinators can only view competition attendance.", corsHeaders);
      }

      const dayParsed = readOptionalString(body.day_label);
      if (!dayParsed.ok) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid day_label (expected day1..day7).", corsHeaders);
      }
      const reqDay = dayParsed.value ? cleanText(dayParsed.value, 1, 40)?.toLowerCase() ?? null : null;
      if (dayParsed.value !== null && (!reqDay || !DAY_LABEL_RE.test(reqDay))) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid day_label (expected day1..day7).", corsHeaders);
      }
      if ((effectiveCheckpoint === "mess" || effectiveCheckpoint === "hostel") && !reqDay) {
        return errorResponse(400, "VALIDATION_ERROR", "day_label is required for mess/hostel.", corsHeaders);
      }

      const compParsed = readOptionalString(body.competition_id);
      if (!compParsed.ok || (compParsed.value !== null && !isValidCompetitionId(compParsed.value))) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid competition_id.", corsHeaders);
      }
      const reqCompId = compParsed.value;
      if (isCoordinator && reqCompId !== null && !assignedCompIds.has(reqCompId)) {
        return errorResponse(403, "FORBIDDEN", "Competition is outside your coordinator assignment.", corsHeaders);
      }

      const PAGE_SIZE = 500;
      // deno-lint-ignore no-explicit-any
      const regsRaw: any[] = [];
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const batch = await deps.fetchVerifiedRegistrationsBatch(offset, PAGE_SIZE);
        if (batch.error) {
          return errorResponse(500, "DB_ERROR", "Failed to load attendance list.", corsHeaders);
        }
        const chunk = Array.isArray(batch.rows) ? batch.rows : [];
        regsRaw.push(...chunk);
        if (chunk.length < PAGE_SIZE) break;
      }

      const CI_PAGE_SIZE = 1000;
      // deno-lint-ignore no-explicit-any
      const checkinsRaw: any[] = [];
      for (let offset = 0; ; offset += CI_PAGE_SIZE) {
        const ciBatch = await deps.fetchPassCheckinsBatch({
          checkpoint: effectiveCheckpoint,
          dayLabel: reqDay,
          competitionId: reqCompId,
          offset,
          limit: CI_PAGE_SIZE,
        });
        if (ciBatch.error) {
          return errorResponse(500, "DB_ERROR", "Failed to load check-in records.", corsHeaders);
        }
        const ciChunk = Array.isArray(ciBatch.rows) ? ciBatch.rows : [];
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
            stayVerified: isIndividualStayPaid(accomMode, r.leader_accommodation_payment_status),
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
              stayVerified: isIndividualStayPaid(accomMode, m.accommodation_payment_status),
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

    const passCode = typeof body.pass_code === "string" ? body.pass_code.trim().toUpperCase() : "";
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
    if (action === "checkin" && isGateStaff && checkpoint !== "gate") {
      return errorResponse(403, "FORBIDDEN", "Gate staff can only check in at the gate checkpoint.", corsHeaders);
    }

    const dayParsed = readOptionalString(body.day_label);
    if (!dayParsed.ok) {
      return errorResponse(400, "VALIDATION_ERROR", "Invalid day_label (expected day1..day7).", corsHeaders);
    }
    const rawDayLabel = dayParsed.value ? cleanText(dayParsed.value, 1, 40)?.toLowerCase() ?? null : null;
    if (dayParsed.value !== null && (!rawDayLabel || !DAY_LABEL_RE.test(rawDayLabel))) {
      return errorResponse(400, "VALIDATION_ERROR", "Invalid day_label (expected day1..day7).", corsHeaders);
    }

    const compParsed = readOptionalString(body.competition_id);
    if (!compParsed.ok || (compParsed.value !== null && !isValidCompetitionId(compParsed.value))) {
      return errorResponse(400, "VALIDATION_ERROR", "Invalid competition_id.", corsHeaders);
    }
    const rawCompId = compParsed.value;

    const memberParsed = readOptionalString(body.member_id);
    if (!memberParsed.ok || (memberParsed.value !== null && !isValidUuid(memberParsed.value))) {
      return errorResponse(400, "VALIDATION_ERROR", "Invalid member_id UUID.", corsHeaders);
    }
    const rawMemberId = memberParsed.value;

    const { data: reg, error: regErr } = await deps.lookupRegistrationByPassCode(passCode);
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

    const [membersRes, checkinsRes] = await Promise.all([
      deps.fetchRegistrationMembers(String(regAny.id)),
      deps.fetchRegistrationCheckins(String(regAny.id)),
    ]);

    if (membersRes.error || checkinsRes.error) {
      return errorResponse(500, "DB_ERROR", "Failed to fetch pass details.", corsHeaders);
    }

    // deno-lint-ignore no-explicit-any
    const membersList: any[] = Array.isArray(membersRes.rows) ? membersRes.rows : [];
    // deno-lint-ignore no-explicit-any
    let checkins: any[] = Array.isArray(checkinsRes.rows) ? checkinsRes.rows : [];

    if (rawMemberId !== null && !membersList.some((m) => String(m.id) === rawMemberId)) {
      return errorResponse(400, "VALIDATION_ERROR", "member_id does not belong to this registration.", corsHeaders);
    }

    const sanitizeCheckins = (list = checkins) =>
      // deno-lint-ignore no-explicit-any
      (list as any[])
        .filter((c) => {
          if (isCoordinator) return c.checkpoint === "competition" && assignedCompIds.has(String(c.competition_id || ""));
          if (isGateStaff) return c.checkpoint === "gate";
          return true;
        })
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
      leaderVerified && isIndividualStayPaid(accomMode, regAny.leader_accommodation_payment_status);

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

      if (!isGateStaff) {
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
      }

      if (!isCoordinator && !isGateStaff) {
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
        const mStayOk = mPassOk && isIndividualStayPaid(accomMode, m.accommodation_payment_status);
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

    const dispatchTelegramNotification = (lines: string[]) => {
      const tgToken = (Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "").trim();
      const tgChatId = (Deno.env.get("TELEGRAM_CHAT_ID") ?? "").trim();
      if (!tgToken || !tgChatId) return;
      const doFetch = deps.sendTelegramRequest ?? fetch;
      const task = (async () => {
        try {
          const res = await doFetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
            method: "POST",
            signal: AbortSignal.timeout(3000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: tgChatId, text: lines.join("\n") }),
          });
          if (!res.ok) {
            logSecurityEvent("telegram_notify_failed", { status: res.status });
          }
        } catch {
          logSecurityEvent("telegram_notify_error");
        }
      })();
      const edgeRuntime = (globalThis as unknown as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
      if (typeof edgeRuntime?.waitUntil === "function") {
        edgeRuntime.waitUntil(task);
      }
    };

    const arenaNames = visibleArenas.map((a) => a.title || a.id).join(", ") || "-";
    const leaderName = String(regAny.full_name || "-");
    const teamName = String(regAny.team_name || "-");

    if (action === "lookup") {
      dispatchTelegramNotification([
        `TECHNORITI '27 Pass Scan`,
        `pass_code: ${String(regAny.pass_code || "-")}`,
        `full_name: ${leaderName}`,
        `team_name: ${teamName}`,
        `checkpoint: lookup`,
        `status: ${String(regAny.status || "-")}`,
        `events: ${arenaNames}`,
      ]);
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
      isIndividualStayPaid(
        accomMode,
        rawMemberId !== null ? targetMember?.accommodation_payment_status : regAny.leader_accommodation_payment_status,
      );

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

    const notifyTelegramCheckin = (statusNote: string) => {
      const detail = checkpoint === "competition"
        ? `competition (${visibleArenas.find((a) => a.id === rawCompId)?.title ?? rawCompId ?? ""})`
        : (rawDayLabel ? `${checkpoint} (${rawDayLabel})` : checkpoint);
      const participantName = String(
        (rawMemberId !== null ? targetMember?.full_name : regAny.full_name) || regAny.full_name || "-",
      );
      dispatchTelegramNotification([
        `TECHNORITI '27 Check-In`,
        `pass_code: ${String(regAny.pass_code || "-")}`,
        `full_name: ${participantName}`,
        `team_name: ${teamName}`,
        `checkpoint: ${detail}`,
        `status: ${statusNote}`,
        `events: ${arenaNames}`,
      ]);
    };

    const cleanBefore = sanitizeCheckins(checkins);
    const existing = findPersonCheckin(rawMemberId, checkpoint, rawDayLabel, rawCompId, cleanBefore);
    if (existing) {
      notifyTelegramCheckin("Already Checked In");
      return jsonResponse(
        { ok: false, checked_in: false, status: `already checked in at ${existing.checked_in_at}`, ...buildSummary() },
        200,
        corsHeaders,
      );
    }

    const insertedRes = await deps.insertPassCheckin({
      registration_id: String(regAny.id),
      registration_member_id: rawMemberId,
      pass_code: String(regAny.pass_code),
      checkpoint,
      day_label: rawDayLabel,
      competition_id: rawCompId,
      checked_in_by: actor.id,
    });

    if (insertedRes.conflict) {
      const existingRow = await deps.findExistingPassCheckin({
        registrationId: String(regAny.id),
        memberId: rawMemberId,
        checkpoint,
        dayLabel: rawDayLabel,
        competitionId: rawCompId,
      });

      const refetchedRes = await deps.fetchRegistrationCheckins(String(regAny.id));
      if (refetchedRes.error) {
        return errorResponse(500, "DB_ERROR", "Failed to fetch check-in history.", corsHeaders);
      }
      const fresh = Array.isArray(refetchedRes.rows) ? refetchedRes.rows : checkins;
      return jsonResponse(
        {
          ok: false,
          checked_in: false,
          status: `already checked in at ${existingRow.checked_in_at ?? "earlier"}`,
          ...buildSummary(fresh),
        },
        200,
        corsHeaders,
      );
    }

    if (insertedRes.error || !insertedRes.data) {
      return errorResponse(500, "DB_ERROR", "Failed to record check-in.", corsHeaders);
    }

    checkins = [insertedRes.data, ...checkins];
    notifyTelegramCheckin("Checked In");
    return jsonResponse({ ok: true, checked_in: true, status: "checked in", ...buildSummary(checkins) }, 200, corsHeaders);
  }, allowedOriginsOverride);
}
