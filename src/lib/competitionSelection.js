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

/**
 * Builds a Map<competitionId, { passCode, role, title }> representing every
 * competition the current user already leads or has joined as a team member.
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
