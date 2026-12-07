import {
  computeAccommodationCharge,
  computeTeamRegistrationTotals,
  deriveAccommodationId,
  deriveFlagsFromAccommodationId,
  formatAccommodationChoiceLabel,
  getAccommodationStatusMeta,
} from './accommodation';

describe('per-member accommodation helpers', () => {
  const rates = { none: 0, lodging: 50, mess: 125, both: 175 };

  test('derives flags and accommodation_id symmetrically', () => {
    expect(deriveAccommodationId(false, false)).toBe('none');
    expect(deriveAccommodationId(false, true)).toBe('lodging');
    expect(deriveAccommodationId(true, false)).toBe('mess');
    expect(deriveAccommodationId(true, true)).toBe('both');

    expect(deriveFlagsFromAccommodationId('both')).toEqual({ wantsMess: true, wantsStay: true });
    expect(deriveFlagsFromAccommodationId('mess')).toEqual({ wantsMess: true, wantsStay: false });
    expect(deriveFlagsFromAccommodationId('lodging')).toEqual({ wantsMess: false, wantsStay: true });
    expect(deriveFlagsFromAccommodationId('none')).toEqual({ wantsMess: false, wantsStay: false });
  });

  test('computes per-person charge from accommodation_plans rates', () => {
    expect(computeAccommodationCharge(false, false, rates)).toBe(0);
    expect(computeAccommodationCharge(false, true, rates)).toBe(50);
    expect(computeAccommodationCharge(true, false, rates)).toBe(125);
    expect(computeAccommodationCharge(true, true, rates)).toBe(175);
    expect(computeAccommodationCharge(true, true, { lodging: 60, mess: 140 })).toBe(200);
  });

  test('computes team vs individual totals accurately', () => {
    const teamResult = computeTeamRegistrationTotals({
      passFee: 250,
      additionalCost: 100,
      mode: 'team',
      leaderWantsMess: true,
      leaderWantsStay: true,
      members: [
        { id: 'm1', full_name: 'Member 1', wants_mess: true, wants_stay: false, accommodation_fee_inr: 125 },
        { id: 'm2', full_name: 'Member 2', wants_mess: false, wants_stay: false, accommodation_fee_inr: 0 },
      ],
      accomRates: rates,
    });
    expect(teamResult.leaderAccomFee).toBe(175);
    expect(teamResult.membersAccomSum).toBe(125);
    expect(teamResult.teamAccomTotal).toBe(300);
    expect(teamResult.leaderPayableTotal).toBe(650);

    const indivResult = computeTeamRegistrationTotals({
      passFee: 250,
      additionalCost: 100,
      mode: 'individual',
      leaderWantsMess: true,
      leaderWantsStay: true,
      members: [
        { id: 'm1', full_name: 'Member 1', wants_mess: true, wants_stay: false, accommodation_fee_inr: 125 },
      ],
      accomRates: rates,
    });
    expect(indivResult.leaderAccomFee).toBe(175);
    expect(indivResult.leaderPayableTotal).toBe(350);
    expect(indivResult.teamAccomTotal).toBe(0);
  });

  test('formats accommodation labels and status chips', () => {
    expect(formatAccommodationChoiceLabel(true, true)).toBe('Mess + Stay');
    expect(formatAccommodationChoiceLabel(true, false)).toBe('Mess Only');
    expect(formatAccommodationChoiceLabel(false, true)).toBe('Stay (Lodging) Only');
    expect(formatAccommodationChoiceLabel(false, false)).toBe('No Mess / Stay');

    expect(getAccommodationStatusMeta('not_required').label).toBe('Not Required');
    expect(getAccommodationStatusMeta('pending').label).toBe('Pending');
    expect(getAccommodationStatusMeta('submitted').label).toBe('Submitted');
    expect(getAccommodationStatusMeta('verified').label).toBe('Verified');
    expect(getAccommodationStatusMeta('rejected').label).toBe('Rejected');
  });
});
