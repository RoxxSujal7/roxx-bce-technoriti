export const ACCOMMODATION_PAYMENT_MODES = {
  TEAM: 'team',
  INDIVIDUAL: 'individual',
};

export const ACCOMMODATION_STATUS_META = {
  not_required: { key: 'not_required', label: 'Not Required', tone: 'neutral' },
  pending: { key: 'pending', label: 'Pending', tone: 'warning' },
  submitted: { key: 'submitted', label: 'Submitted', tone: 'info' },
  verified: { key: 'verified', label: 'Verified', tone: 'success' },
  rejected: { key: 'rejected', label: 'Rejected', tone: 'danger' },
};

export function deriveAccommodationId(wantsMess, wantsStay) {
  const mess = Boolean(wantsMess);
  const stay = Boolean(wantsStay);
  if (mess && stay) return 'both';
  if (mess) return 'mess';
  if (stay) return 'lodging';
  return 'none';
}

export function deriveFlagsFromAccommodationId(accommodationId) {
  const id = String(accommodationId || 'none').toLowerCase();
  return {
    wantsMess: id === 'mess' || id === 'both',
    wantsStay: id === 'lodging' || id === 'both',
  };
}

export function computeAccommodationCharge(wantsMess, wantsStay, accomRates = {}) {
  const mess = Boolean(wantsMess);
  const stay = Boolean(wantsStay);
  if (!mess && !stay) return 0;
  if (mess && stay) {
    if (accomRates.both != null) return Number(accomRates.both) || 0;
    return (Number(accomRates.lodging) || 0) + (Number(accomRates.mess) || 0);
  }
  if (mess) return Number(accomRates.mess) || 0;
  return Number(accomRates.lodging) || 0;
}

export function formatAccommodationChoiceLabel(wantsMess, wantsStay, fallbackAccommodationId = 'none') {
  const hasExplicit = typeof wantsMess === 'boolean' || typeof wantsStay === 'boolean';
  const flags = hasExplicit
    ? { wantsMess: Boolean(wantsMess), wantsStay: Boolean(wantsStay) }
    : deriveFlagsFromAccommodationId(fallbackAccommodationId);
  if (flags.wantsMess && flags.wantsStay) return 'Mess + Stay';
  if (flags.wantsMess) return 'Mess Only';
  if (flags.wantsStay) return 'Stay (Lodging) Only';
  return 'No Mess / Stay';
}

export function getAccommodationStatusMeta(status) {
  const key = String(status || 'not_required').toLowerCase();
  return ACCOMMODATION_STATUS_META[key] || ACCOMMODATION_STATUS_META.not_required;
}

export function computeTeamRegistrationTotals({
  passFee = 0,
  additionalCost = 0,
  mode = 'team',
  leaderWantsMess = false,
  leaderWantsStay = false,
  members = [],
  accomRates = {},
}) {
  const normalizedMode = mode === 'individual' ? 'individual' : 'team';
  const leaderAccomFee = computeAccommodationCharge(leaderWantsMess, leaderWantsStay, accomRates);
  const memberBreakdowns = (Array.isArray(members) ? members : []).map((m) => {
    const hasFlags = typeof m.wants_mess === 'boolean' || typeof m.wants_stay === 'boolean';
    const fee = m.accommodation_fee_inr != null
      ? Number(m.accommodation_fee_inr) || 0
      : hasFlags
        ? computeAccommodationCharge(m.wants_mess, m.wants_stay, accomRates)
        : 0;
    return {
      ...m,
      computed_accommodation_fee_inr: fee,
    };
  });

  const membersAccomSum = memberBreakdowns.reduce((sum, m) => sum + m.computed_accommodation_fee_inr, 0);
  const teamAccomTotal = normalizedMode === 'team' ? leaderAccomFee + membersAccomSum : 0;
  const leaderPayableTotal = Number(passFee || 0) + Number(additionalCost || 0) + teamAccomTotal;

  return {
    mode: normalizedMode,
    leaderAccomFee,
    membersAccomSum,
    teamAccomTotal,
    leaderPayableTotal,
    memberBreakdowns,
  };
}
