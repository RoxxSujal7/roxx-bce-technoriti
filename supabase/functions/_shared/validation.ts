const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UTR_REGEX = /^\d{12}$/;
const PHONE_10_REGEX = /^\d{10}$/;
const COMP_ID_REGEX = /^[a-z0-9_-]{2,40}$/;
export const MAX_TEAM_SIZE = 25;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function cleanText(value: unknown, minLen: number, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < minLen || trimmed.length > maxLen) return null;
  return trimmed;
}

export function cleanPhone10(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/\D/g, "");
  return PHONE_10_REGEX.test(digits) ? digits : null;
}

export function cleanUtr12(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, "").toUpperCase();
  return UTR_REGEX.test(trimmed) ? trimmed : null;
}

export function isValidCompetitionId(value: unknown): value is string {
  return typeof value === "string" && COMP_ID_REGEX.test(value.trim());
}

export function parseStrictInt(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

export function parsePagination(url: URL, defaultLimit = 20, maxLimit = 50): {
  page: number;
  limit: number;
  offset: number;
} {
  const rawPage = Number(url.searchParams.get("page") ?? "1");
  const rawLimit = Number(url.searchParams.get("limit") ?? String(defaultLimit));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  return { page, limit, offset: (page - 1) * limit };
}

export function sanitizeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  const formulaSafe = /^[\t\r\n]|^\s*[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export interface ParsedAdditionalArena {
  competition_id: string;
  team_size: number;
  team_name: string;
}

export function parseAdditionalArenas(
  rawArenas: unknown,
  rawIds: unknown,
  primaryArenaId: string,
  primaryTeamName: string,
): { ok: true; ids: string[]; structured: ParsedAdditionalArena[] | null } | { ok: false; message: string } {
  if (rawArenas !== undefined && rawArenas !== null) {
    if (!Array.isArray(rawArenas) || rawArenas.length > 10) {
      return { ok: false, message: "Additional arenas must be an array of at most 10 competition entries." };
    }
    const ids: string[] = [];
    const structured: ParsedAdditionalArena[] = [];
    const seen = new Set<string>([primaryArenaId]);
    for (const entry of rawArenas) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return { ok: false, message: "Each additional arena entry must be an object." };
      }
      const obj = entry as Record<string, unknown>;
      if (!isValidCompetitionId(obj.competition_id)) {
        return { ok: false, message: "Invalid competition ID in additional_arenas." };
      }
      const cleanId = obj.competition_id.trim();
      if (seen.has(cleanId)) continue;
      const itemSize = parseStrictInt(obj.team_size, 1, MAX_TEAM_SIZE);
      if (itemSize === null) {
        return { ok: false, message: `Team size for ${cleanId} must be a whole number between 1 and ${MAX_TEAM_SIZE}.` };
      }
      const itemName = cleanText(obj.team_name ?? primaryTeamName, 2, 80);
      if (!itemName) {
        return { ok: false, message: `Team name for ${cleanId} must be between 2 and 80 characters.` };
      }
      seen.add(cleanId);
      ids.push(cleanId);
      structured.push({ competition_id: cleanId, team_size: itemSize, team_name: itemName });
    }
    return { ok: true, ids, structured };
  }

  const rawList = rawIds ?? [];
  if (!Array.isArray(rawList) || rawList.length > 10) {
    return { ok: false, message: "Additional arenas must be an array of at most 10 competition IDs." };
  }
  const ids: string[] = [];
  for (const item of rawList) {
    if (!isValidCompetitionId(item)) {
      return { ok: false, message: "Invalid competition ID in additional_arena_ids." };
    }
    const cleanId = item.trim();
    if (cleanId !== primaryArenaId && !ids.includes(cleanId)) {
      ids.push(cleanId);
    }
  }
  return { ok: true, ids, structured: null };
}

const VALID_ACCOMMODATION_MODES = new Set(["team", "individual"]);
const VALID_ACCOMMODATIONS = new Set(["none", "lodging", "mess", "both"]);

export function parseAccommodationSelection(
  body: Record<string, unknown>,
  defaultMode: "team" | "individual" | null = "team",
):
  | {
      ok: true;
      mode: "team" | "individual" | null;
      accommodationId: string;
      wantsMess: boolean | null;
      wantsStay: boolean | null;
    }
  | { ok: false; message: string } {
  let mode: "team" | "individual" | null = defaultMode;
  if (body.accommodation_payment_mode !== undefined && body.accommodation_payment_mode !== null && body.accommodation_payment_mode !== "") {
    if (typeof body.accommodation_payment_mode !== "string" || !VALID_ACCOMMODATION_MODES.has(body.accommodation_payment_mode.trim())) {
      return { ok: false, message: "accommodation_payment_mode must be 'team' or 'individual'." };
    }
    mode = body.accommodation_payment_mode.trim() as "team" | "individual";
  }

  const hasMessFlag = typeof body.leader_wants_mess === "boolean";
  const hasStayFlag = typeof body.leader_wants_stay === "boolean";
  const hasAnyFlag = hasMessFlag || hasStayFlag;

  if ((body.leader_wants_mess !== undefined && !hasMessFlag) || (body.leader_wants_stay !== undefined && !hasStayFlag)) {
    return { ok: false, message: "leader_wants_mess and leader_wants_stay must be booleans." };
  }

  if (hasAnyFlag) {
    const wantsMess = hasMessFlag ? (body.leader_wants_mess as boolean) : false;
    const wantsStay = hasStayFlag ? (body.leader_wants_stay as boolean) : false;
    const accommodationId = wantsMess && wantsStay ? "both" : wantsMess ? "mess" : wantsStay ? "lodging" : "none";
    return { ok: true, mode, accommodationId, wantsMess, wantsStay };
  }

  if (typeof body.accommodation_id === "string" && VALID_ACCOMMODATIONS.has(body.accommodation_id)) {
    return { ok: true, mode, accommodationId: body.accommodation_id, wantsMess: null, wantsStay: null };
  }

  return { ok: false, message: "All delegate, team name (2..80 chars), arena, phone (10 digits), and accommodation fields are required." };
}
