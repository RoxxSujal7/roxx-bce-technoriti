import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Admin from '../screens/Admin';
import * as AuthContext from '../context/AuthContext';
import * as ThemeContext from '../context/ThemeContext';
import * as supabaseClientModule from '../lib/supabaseClient';

describe('Admin Stay & Mess Queue (2.1 regression checks)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function setupMocks({ registrations = [], memberPayments = [], leaderAccommodationPayments = [] } = {}) {
    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({
      isLight: false,
      toggleTheme: jest.fn(),
    });

    const profile = {
      id: 'admin-1',
      role: 'super_admin',
      email: 'admin@bcebhagalpur.ac.in',
      full_name: 'Admin User',
      is_active: true,
    };

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt-admin', user: { id: profile.id, email: profile.email } },
      user: { id: profile.id, email: profile.email },
      profile,
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }],
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshMfaState: jest.fn().mockResolvedValue({ aal: { currentLevel: 'aal2' }, factors: [] }),
      refreshRegistrationOpen: jest.fn().mockResolvedValue(true),
      signOut: jest.fn(),
    });

    return jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (name, opts) => {
      if (name === 'get-admin-registrations') {
        const statusFilter = opts?.query?.status || '';
        const filteredRegs = statusFilter
          ? registrations.filter((r) => r.status === statusFilter)
          : registrations;
        return {
          registrations: filteredRegs,
          total: filteredRegs.length,
          summary: { pending_verification: filteredRegs.filter((r) => r.status === 'PENDING_VERIFICATION').length },
          member_payments: memberPayments,
          ...(leaderAccommodationPayments !== undefined
            ? { leader_accommodation_payments: leaderAccommodationPayments }
            : {}),
          audit_logs: [],
          audit_pagination: { page: 1, limit: 30, total: 0, total_pages: 1 },
        };
      }
      if (name === 'manage-competitions') {
        return {
          competitions: [],
          accommodation_plans: [],
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100, registration_open: true },
          payment_settings: null,
        };
      }
      if (name === 'manage-admins') {
        return { staff: [], assignments: [] };
      }
      if (name === 'verify-payment') {
        return { ok: true };
      }
      return {};
    });
  }

  test('renders Stay & Mess table once, excludes bundled not_required rows, includes verified leader stay on pending-verification, and clears stale selectedAccomPay', async () => {
    const verifyLeaderReg = {
      id: 'reg-1',
      pass_code: 'TR27-PENDINGREG1',
      full_name: 'Reg Leader',
      roll_number: '24001',
      phone: '9876543210',
      college: 'BCE',
      branch: 'CSE',
      primary_arena_id: 'robowar',
      team_name: 'Alpha',
      computed_total_inr: 250,
      status: 'PENDING_VERIFICATION',
      accommodation_payment_mode: 'individual',
      leader_accommodation_fee_inr: 175,
      leader_accommodation_payment_status: 'not_required',
      payments: [
        {
          id: 'pay-1',
          utr_number: '111122223333',
          amount_inr: 250,
          status: 'PENDING_VERIFICATION',
          submitted_at: '2026-12-10T10:00:00Z',
        },
      ],
    };

    const verifiedLeaderSeparateStay = {
      id: 'reg-2',
      pass_code: 'TR27-STAYLEADER',
      full_name: 'Verified Leader Separate',
      roll_number: '24002',
      accommodation_id: 'both',
      accommodation_days: 1,
      accommodation_payment_mode: 'individual',
      leader_wants_mess: true,
      leader_wants_stay: true,
      leader_accommodation_fee_inr: 175,
      leader_accommodation_payment_status: 'submitted',
      leader_accommodation_utr_number: '444455556666',
      status: 'VERIFIED',
      profile: { email: 'leader2@example.com' },
    };

    const bundledMember = {
      id: 'mem-bundled',
      full_name: 'Bundled Member',
      roll_number: '24003',
      fee_inr: 425,
      payment_status: 'PENDING_VERIFICATION',
      accommodation_fee_inr: 175,
      accommodation_payment_status: 'not_required',
      wants_mess: true,
      wants_stay: true,
      registration: { pass_code: 'TR27-BUNDLED01' },
      profile: { email: 'bundled@example.com' },
    };

    const separateMember = {
      id: 'mem-separate',
      full_name: 'Separate Stay Member',
      roll_number: '24004',
      fee_inr: 250,
      payment_status: 'VERIFIED',
      accommodation_fee_inr: 125,
      accommodation_payment_status: 'submitted',
      accommodation_utr_number: '777788889999',
      wants_mess: true,
      wants_stay: false,
      registration: { pass_code: 'TR27-SEPMEM001' },
      profile: { email: 'sep@example.com' },
    };

    const callSpy = setupMocks({
      registrations: [verifyLeaderReg, verifiedLeaderSeparateStay],
      memberPayments: [bundledMember, separateMember],
      leaderAccommodationPayments: [verifiedLeaderSeparateStay],
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    const regsBtn = await screen.findByRole('button', { name: /^Registrations$/i });
    fireEvent.click(regsBtn);

    await waitFor(() => {
      expect(screen.getAllByRole('table', { name: /Individual stay and mess payments/i })).toHaveLength(1);
    });

    const regsStayTable = screen.getByRole('table', { name: /Individual stay and mess payments/i });
    expect(within(regsStayTable).queryByText(/Bundled Member/i)).not.toBeInTheDocument();
    expect(within(regsStayTable).queryByText(/Reg Leader \(Leader\)/i)).not.toBeInTheDocument();

    const pendingBtn = await screen.findByRole('button', { name: /Payment Verification/i });
    fireEvent.click(pendingBtn);

    await waitFor(() => {
      expect(screen.getAllByRole('table', { name: /Individual stay and mess payments/i })).toHaveLength(1);
    });

    const stayTable = screen.getByRole('table', { name: /Individual stay and mess payments/i });
    expect(within(stayTable).getByText(/Verified Leader Separate \(Leader\)/i)).toBeInTheDocument();
    expect(within(stayTable).getByText(/Separate Stay Member/i)).toBeInTheDocument();
    expect(within(stayTable).queryByText(/Bundled Member/i)).not.toBeInTheDocument();
    expect(within(stayTable).queryByText(/Reg Leader \(Leader\)/i)).not.toBeInTheDocument();

    // Open Stay & Mess inspect sheet first, then click Registration Inspect while Sheet state is still active (simulating direct DOM click / non-cleared state)
    fireEvent.click(within(stayTable).getByRole('button', { name: /Inspect stay\/mess payment TR27-STAYLEADER/i }));
    expect(await screen.findByText(/Reconcile Stay\/Mess Fee/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Inspect TR27-PENDINGREG1/i, hidden: true }));
    expect(await screen.findByText(/Reconcile Registration • TR27-PENDINGREG1/i)).toBeInTheDocument();
    expect(screen.queryByText(/Reconcile Stay\/Mess Fee/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Approve & Issue Verified Pass/i }));

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith('verify-payment', {
        method: 'POST',
        body: {
          payment_id: 'pay-1',
          decision: 'VERIFIED',
          confirmed_amount_inr: 250,
        },
      });
    });

    // Also verify Stay & Mess -> Team Join Member transition clears selectedAccomPay
    const stayTableAfter = await screen.findByRole('table', { name: /Individual stay and mess payments/i });
    fireEvent.click(within(stayTableAfter).getByRole('button', { name: /Inspect stay\/mess payment TR27-STAYLEADER/i }));
    expect(await screen.findByText(/Reconcile Stay\/Mess Fee/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Inspect join payment TR27-BUNDLED01/i, hidden: true }));
    expect(await screen.findByText(/Reconcile Team Join Fee • TR27-BUNDLED01/i)).toBeInTheDocument();
    expect(screen.queryByText(/Reconcile Stay\/Mess Fee/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Approve & Verify Join Pass/i }));

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith('verify-payment', {
        method: 'POST',
        body: {
          member_id: 'mem-bundled',
          decision: 'VERIFIED',
          confirmed_amount_inr: 425,
        },
      });
    });
  });

  test('falls back to fetching unfiltered registrations when leader_accommodation_payments is omitted on pending-verification', async () => {
    const verifiedLeaderSeparateStay = {
      id: 'reg-verified-fallback',
      pass_code: 'TR27-FALLBACK01',
      full_name: 'Fallback Leader',
      roll_number: '24099',
      accommodation_id: 'both',
      accommodation_days: 1,
      accommodation_payment_mode: 'individual',
      leader_wants_mess: true,
      leader_wants_stay: true,
      leader_accommodation_fee_inr: 175,
      leader_accommodation_payment_status: 'submitted',
      leader_accommodation_utr_number: '999900001111',
      status: 'VERIFIED',
      profile: { email: 'fallback@example.com' },
    };

    setupMocks({
      registrations: [verifiedLeaderSeparateStay],
      memberPayments: [],
      leaderAccommodationPayments: undefined,
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    const pendingBtn = await screen.findByRole('button', { name: /Payment Verification/i });
    fireEvent.click(pendingBtn);

    const stayTable = await screen.findByRole('table', { name: /Individual stay and mess payments/i });
    expect(within(stayTable).getByText(/Fallback Leader \(Leader\)/i)).toBeInTheDocument();
  });
});
