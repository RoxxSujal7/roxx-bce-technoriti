/**
 * Shared helpers for competition team-size ranges, Solo/Team mode labels,
 * and per-arena team configuration across Register and Dashboard Edit screens.
 */

export function parseTeamRange(comp) {
  if (!comp) return { min: 1, max: 4 };
  if (typeof comp.min_team_size === 'number' && typeof comp.max_team_size === 'number') {
    return { min: comp.min_team_size, max: comp.max_team_size };
  }
  const nums = String(comp.team_size || '1-4').match(/\d+/g)?.map(Number) || [1, 4];
  return { min: nums[0], max: nums.length > 1 ? nums[1] : nums[0] };
}

export function clampTeamSize(comp, rawSize) {
  const range = parseTeamRange(comp);
  const numeric = parseInt(rawSize, 10);
  if (!Number.isFinite(numeric)) return range.min;
  return Math.min(range.max, Math.max(range.min, numeric));
}

export function getTeamSizeOptions(comp) {
  if (!comp) return [];
  const range = parseTeamRange(comp);
  const opts = [];
  for (let i = range.min; i <= range.max; i += 1) {
    opts.push({
      value: String(i),
      label: i === 1 ? '1 (Solo)' : `${i} Members (Team)`,
    });
  }
  return opts;
}

export function formatTeamModeSummary(comp, teamSize) {
  const range = parseTeamRange(comp);
  const size = clampTeamSize(comp, teamSize);
  if (range.min === 1 && range.max === 1) return 'Solo Event · 1 Participant';
  if (size === 1) return `Solo Entry · Allowed 1–${range.max}`;
  if (range.min === range.max) return `Team of ${range.max} Members`;
  return `Team of ${size} · Allowed ${range.min}–${range.max} Members`;
}

export function normalizeTeamName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ');
}

export function buildDefaultAdditionalEntry(comp, fallbackTeamName = '') {
  const range = parseTeamRange(comp);
  const cleanName = normalizeTeamName(fallbackTeamName);
  return {
    teamSize: String(range.min),
    teamName: cleanName.length >= 2 ? cleanName : '',
  };
}

export const MIN_STAY_DAYS = 1;
export const MAX_STAY_DAYS = 7;

export const STAY_DAYS_OPTIONS = Array.from({ length: MAX_STAY_DAYS }, (_, idx) => ({
  value: String(idx + 1),
  label: idx === 0 ? '1 Day' : `${idx + 1} Days`,
}));

export const STAY_PLAN_META = {
  none: { id: 'none', title: 'No Stay Needed', shortLabel: 'No Stay', desc: 'Day scholar / local commute' },
  lodging: { id: 'lodging', title: 'Lodging Only', shortLabel: 'Lodging Only', desc: 'Bedding & 24/7 security' },
  mess: { id: 'mess', title: 'Mess Dining Only', shortLabel: 'Mess Only', desc: 'Breakfast, Lunch & Dinner' },
  both: { id: 'both', title: 'Full All-Inclusive', shortLabel: 'Stay + Mess', desc: 'Hostel + 3 Meals Combo' },
};

export function clampStayDays(rawDays) {
  const numeric = parseInt(rawDays, 10);
  if (!Number.isFinite(numeric)) return MIN_STAY_DAYS;
  return Math.min(MAX_STAY_DAYS, Math.max(MIN_STAY_DAYS, numeric));
}

export function computeIndividualStayFee(accommodationId, stayDays, accomRates) {
  const cleanId = String(accommodationId || 'none').toLowerCase();
  if (!cleanId || cleanId === 'none') return 0;
  const dailyRate = Math.max(0, Number(accomRates?.[cleanId] ?? 0));
  return dailyRate * clampStayDays(stayDays);
}

export function formatStayWithDays(accommodationId, stayDays, customPlanName = '') {
  const cleanId = String(accommodationId || 'none').toLowerCase();
  const baseLabel =
    customPlanName ||
    STAY_PLAN_META[cleanId]?.shortLabel ||
    (cleanId ? cleanId : 'No Stay');
  if (!cleanId || cleanId === 'none') return baseLabel;
  const days = clampStayDays(stayDays);
  return `${baseLabel} · ${days} ${days === 1 ? 'Day' : 'Days'}`;
}

/**
 * Builds a Map<competitionId, { passCode, role, title }> representing every
 * competition where the current user already holds a VERIFIED registration
 * or VERIFIED team membership. Unverified/rejected attempts do not lock events.
 */
export function collectUserParticipatingArenas({
  registrations = [],
  joinedRegistrations = [],
  excludeRegistrationId = '',
} = {}) {
  const map = new Map();
  const excluded = excludeRegistrationId ? String(excludeRegistrationId) : '';

  const recordFromList = (list, role) => {
    if (!Array.isArray(list)) return;
    for (const reg of list) {
      if (!reg) continue;
      if (excluded && String(reg.id) === excluded) continue;

      const isVerifiedParticipation =
        role === 'member'
          ? String(reg.member_payment_status || '').toUpperCase() === 'VERIFIED'
          : String(reg.status || '').toUpperCase() === 'VERIFIED';
      if (!isVerifiedParticipation) continue;

      const passCode = reg.pass_code || '';
      if (reg.primary_arena_id && !map.has(reg.primary_arena_id)) {
        map.set(reg.primary_arena_id, {
          passCode,
          role,
          title: reg.primary_competition?.title || reg.primary_arena_id,
        });
      }
      if (Array.isArray(reg.arenas)) {
        for (const arena of reg.arenas) {
          if (arena?.competition_id && !map.has(arena.competition_id)) {
            map.set(arena.competition_id, {
              passCode,
              role,
              title: arena.competition?.title || arena.competition_id,
            });
          }
        }
      }
    }
  };

  recordFromList(registrations, 'leader');
  recordFromList(joinedRegistrations, 'member');
  return map;
}
