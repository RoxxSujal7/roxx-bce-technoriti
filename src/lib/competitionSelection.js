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
