import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import QRCode from 'qrcode';
import Register from '../screens/Register';
import RegistrationDetailsPanel, { buildPassDisplayData } from './RegistrationDetailsPanel';
import EntryPassPrintModal from './EntryPassPrintModal';
import * as AuthContext from '../context/AuthContext';
import * as ThemeContext from '../context/ThemeContext';
import * as supabaseClientModule from '../lib/supabaseClient';

jest.mock('../lib/supabaseClient', () => {
  const actual = jest.requireActual('../lib/supabaseClient');
  let mockConfigured = actual.isSupabaseConfigured;
  return {
    __esModule: true,
    ...actual,
    get isSupabaseConfigured() {
      return mockConfigured;
    },
    __setMockConfigured: (next) => {
      mockConfigured = Boolean(next);
    },
    __resetMockConfigured: () => {
      mockConfigured = actual.isSupabaseConfigured;
    },
  };
});

describe('Register checkout state (2.7) and Pass details/roster display (2.8)', () => {
  const origIO = window.IntersectionObserver;
  const origRO = window.ResizeObserver;
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origRegEnv = process.env.REACT_APP_REGISTRATION_OPEN;

  beforeAll(() => {
    window.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
  });

  afterAll(() => {
    window.IntersectionObserver = origIO;
    window.ResizeObserver = origRO;
    HTMLCanvasElement.prototype.getContext = origGetContext;
    process.env.REACT_APP_REGISTRATION_OPEN = origRegEnv;
  });

  afterEach(() => {
    supabaseClientModule.__resetMockConfigured();
    jest.restoreAllMocks();
  });

  function setupRegisterMocks({ pricing = { first_team_fee_inr: 250, repeat_team_fee_inr: 100 }, edgeHandler }) {
    supabaseClientModule.__setMockConfigured(true);
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';
    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({ isLight: false, toggleTheme: jest.fn() });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt-1', user: { id: 'u-1', email: 'u1@example.com' } },
      user: { id: 'u-1', email: 'u1@example.com' },
      profile: {
        id: 'u-1',
        full_name: 'Riya Verma',
        roll_number: '24CSE22',
        phone: '9876543210',
        college: 'BCE Bhagalpur',
        branch: 'CSE',
        year_of_study: '2nd Year',
        is_active: true,
        has_paid_first_pass: false,
      },
      registrationOpen: true,
      registrationStatusLoading: false,
      refreshProfile: jest.fn().mockResolvedValue({}),
    });

    jest.spyOn(supabaseClientModule, 'fetchPublicCatalog').mockResolvedValue({
      competitions: [
        { id: 'hackathon', title: 'The Limited-AI Hackathon', category: 'Technical', team_size: '2-4 Members', min_team_size: 2, max_team_size: 4, is_active: true },
        { id: 'robowar', title: 'RoboWar', category: 'Technical', team_size: '1-4 Members', min_team_size: 1, max_team_size: 4, is_active: true },
      ],
      accommodation_plans: [
        { id: 'none', name: 'No Stay', price_per_person_inr: 0, is_active: true },
        { id: 'lodging', name: 'Lodging Only', price_per_person_inr: 50, is_active: true },
        { id: 'mess', name: 'Mess Only', price_per_person_inr: 125, is_active: true },
        { id: 'both', name: 'Stay + Mess', price_per_person_inr: 175, is_active: true },
      ],
      pricing_settings: pricing,
    });
    jest.spyOn(supabaseClientModule, 'checkTeamNameAvailability').mockResolvedValue({
      available: true,
      message: 'Available in The Limited-AI Hackathon',
    });

    return jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (name, opts) => {
      if (name === 'get-my-registrations') {
        return {
          registrations: [],
          joined_registrations: [],
          payment_details: { configured: true, bank_name: 'SBI', account_number: '11223344', ifsc_code: 'SBIN0001234' },
        };
      }
      if (edgeHandler) return edgeHandler(name, opts);
      return {};
    });
  }

  test('2.7: ₹0 VERIFIED registration opens confirmation view without UTR form or duplicate-arena error', async () => {
    setupRegisterMocks({
      pricing: { first_team_fee_inr: 0, repeat_team_fee_inr: 0 },
      edgeHandler: async (name) => {
        if (name === 'create-registration') {
          return {
            registration: {
              id: 'reg-free-1',
              pass_code: 'TR27-FREE000001',
              full_name: 'Riya Verma',
              primary_arena_id: 'hackathon',
              team_size: 2,
              accommodation_id: 'none',
              accommodation_days: 1,
              team_entry_fee_snapshot_inr: 0,
              additional_fee_snapshot_inr: 0,
              accommodation_fee_snapshot_inr: 0,
              computed_total_inr: 0,
              status: 'VERIFIED',
              arenas: [{ competition_id: 'hackathon', is_primary: true, team_size: 2, team_name: 'ZeroTeam' }],
            },
          };
        }
        return {};
      },
    });

    render(
      <MemoryRouter initialEntries={['/register?arena=hackathon']}>
        <Register />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Next/i }));
    await screen.findByText(/02 \/\/ Arena Selection/i);
    fireEvent.change(screen.getByLabelText(/^Team Name \*$/i), { target: { value: 'ZeroTeam' } });
    await screen.findByText(/Available/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    fireEvent.click(await screen.findByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i }));
    expect(await screen.findByText(/Registration Confirmed — Verified Pass/i)).toBeInTheDocument();
    expect(screen.getByText('TR27-FREE000001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Submit UTR/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/You are already registered or part of a team for/i)).not.toBeInTheDocument();
  }, 15000);

  test('2.7: Resume Payment keeps server breakdown consistent and post-UTR submission clears idempotencyKeyRef', async () => {
    const seenKeys = [];
    let callCount = 0;
    const edgeSpy = setupRegisterMocks({
      edgeHandler: async (name, opts) => {
        if (name === 'create-registration') {
          seenKeys.push(opts?.body?.idempotency_key);
          callCount += 1;
          return {
            registration: {
              id: `reg-${callCount}`,
              pass_code: `TR27-DRAFT0000${callCount}`,
              full_name: 'Riya Verma',
              primary_arena_id: opts?.body?.primary_arena_id || 'hackathon',
              team_size: opts?.body?.team_size || 2,
              accommodation_id: 'none',
              accommodation_days: 1,
              team_entry_fee_snapshot_inr: 250,
              additional_fee_snapshot_inr: 0,
              accommodation_fee_snapshot_inr: 0,
              computed_total_inr: 250,
              status: 'PENDING_PAYMENT',
              arenas: [{ competition_id: opts?.body?.primary_arena_id || 'hackathon', is_primary: true, team_size: 2, team_name: opts?.body?.team_name }],
            },
            payment_details: { configured: true, bank_name: 'SBI', account_number: '11223344', ifsc_code: 'SBIN0001234' },
          };
        }
        if (name === 'submit-utr') {
          return {
            payment: { id: 'pay-1', utr_number: opts?.body?.utr_number, status: 'PENDING_VERIFICATION' },
            registration: { id: 'reg-1', status: 'PENDING_VERIFICATION' },
          };
        }
        return {};
      },
    });

    render(
      <MemoryRouter initialEntries={['/register?arena=hackathon']}>
        <Register />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Next/i }));
    await screen.findByText(/02 \/\/ Arena Selection/i);
    fireEvent.change(screen.getByLabelText(/^Team Name \*$/i), { target: { value: 'Alpha Squad' } });
    await screen.findByText(/Available/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    fireEvent.click(await screen.findByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText('Payable Total (Verified)').nextSibling).toHaveTextContent('₹250');

    // Pay Later -> change unsaved accommodation to Full All-Inclusive (₹175) -> click Resume Payment without saving
    fireEvent.click(within(modal).getByRole('button', { name: /Pay Later/i }));
    fireEvent.click(screen.getByRole('button', { name: /Back/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByText(/Full All-Inclusive/i));

    fireEvent.click(screen.getByRole('button', { name: /Resume Payment/i }));
    const resumedModal = await screen.findByRole('dialog');
    // Authoritative total and modal Fee Breakdown both remain ₹250 / ₹0 stay (not unsaved ₹175 stay)
    expect(within(resumedModal).getByText(/No Stay Needed/i)).toBeInTheDocument();
    expect(within(resumedModal).getByText('Payable Total (Verified)').nextSibling).toHaveTextContent('₹250');

    // Submit UTR, close receipt, and submit another registration -> must generate a new idempotency_key
    fireEvent.change(within(resumedModal).getByLabelText(/12-Digit UTR/i), { target: { value: '123456789012' } });
    fireEvent.click(within(resumedModal).getByRole('button', { name: /Submit UTR for Verification/i }));
    expect(await screen.findByText(/UTR Submitted — Pending Verification/i)).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Close/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/04 \/\/ Checkout/i);
    fireEvent.click(screen.getByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i }));
    await waitFor(() => expect(edgeSpy.mock.calls.filter(([fn]) => fn === 'create-registration')).toHaveLength(2));
    expect(seenKeys[0]).toBeTruthy();
    expect(seenKeys[1]).toBeTruthy();
    expect(seenKeys[1]).not.toBe(seenKeys[0]);
  }, 20000);

  test('2.8: RegistrationDetailsPanel & EntryPassPrintModal show full Pass+Extra fee, real leader status, leader days, and no teammate stay bleed', async () => {
    jest.spyOn(QRCode, 'toDataURL').mockResolvedValue('data:image/png;base64,stub');

    const leaderDetails = buildPassDisplayData({
      reg: {
        id: 'reg-leader',
        pass_code: 'TR27-LEADER0001',
        status: 'VERIFIED',
        full_name: 'Leader Name',
        team_name: 'Titans',
        primary_arena_id: 'hackathon',
        primary_competition: { id: 'hackathon', title: 'Hackathon' },
        team_size: 2,
        team_entry_fee_snapshot_inr: 250,
        primary_fee_snapshot_inr: 0,
        additional_fee_snapshot_inr: 100,
        accommodation_id: 'both',
        accommodation_days: 2,
        accommodation_fee_snapshot_inr: 350,
        computed_total_inr: 700,
        accommodation_payment_mode: 'individual',
        leader_wants_mess: true,
        leader_wants_stay: true,
        leader_accommodation_fee_inr: 350,
        leader_accommodation_payment_status: 'verified',
        arenas: [
          { competition_id: 'hackathon', is_primary: true, team_size: 2, team_name: 'Titans', fee_snapshot_inr: 0 },
          { competition_id: 'robowar', is_primary: false, team_size: 2, team_name: 'Titans', fee_snapshot_inr: 100, competition: { id: 'robowar', title: 'RoboWar' } },
        ],
        members: [
          {
            id: 'mem-1',
            full_name: 'Member NoStay',
            roll_number: '24ME01',
            payment_status: 'VERIFIED',
            accommodation_id: 'none',
            accommodation_fee_inr: 0,
            accommodation_payment_status: 'not_required',
          },
        ],
      },
      isJoined: false,
    });

    expect(leaderDetails.passEntryFeeInr).toBe(350);
    expect(leaderDetails.leaderAccomLabel).toMatch(/2 Days/i);

    const { rerender } = render(<RegistrationDetailsPanel details={leaderDetails} />);
    expect(screen.getByText(/₹350 \(Pass ₹250 \+ Extra ₹100\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Mess \+ Stay · 2 Days/i)).toBeInTheDocument();
    expect(screen.getByText(/No Mess \/ Stay/i)).toBeInTheDocument();

    const modalLeader = render(<EntryPassPrintModal passData={leaderDetails} onClose={() => {}} />);
    await waitFor(() => expect(screen.getByText(/Pass ₹250 \+ RoboWar ₹100 \+ Stay ₹350/i)).toBeInTheDocument());
    expect(screen.queryByText(/items sum/i)).not.toBeInTheDocument();
    modalLeader.unmount();

    // Joined member viewing team where leader is still PENDING_VERIFICATION
    const joinedPendingLeaderDetails = buildPassDisplayData({
      reg: {
        id: 'reg-unverified-leader',
        pass_code: 'TR27-UNVLEAD01',
        status: 'PENDING_VERIFICATION',
        full_name: 'Unverified Leader',
        team_name: 'PendingTeam',
        primary_arena_id: 'hackathon',
        team_size: 3,
        accommodation_id: 'both',
        accommodation_days: 3,
        leader_wants_mess: true,
        leader_wants_stay: true,
        member_payment_status: 'VERIFIED',
        member_fee_inr: 250,
        member_event_fee_inr: 250,
        member_accommodation_id: 'lodging',
        member_accommodation_days: 2,
        members: [
          {
            id: 'mem-self',
            full_name: 'Joined Self',
            roll_number: '24EE02',
            payment_status: 'VERIFIED',
            accommodation_id: 'none',
          },
        ],
      },
      isJoined: true,
    });

    rerender(<RegistrationDetailsPanel details={joinedPendingLeaderDetails} />);
    expect(screen.getByText(/Confirmed Team Roster \(1 \/ 3\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Leader \(Unverified\)/i)).toBeInTheDocument();
    expect(screen.getByText(/No Mess \/ Stay/i)).toBeInTheDocument();

    render(<EntryPassPrintModal passData={joinedPendingLeaderDetails} onClose={() => {}} />);
    expect(await screen.findByText(/Team Roster \(1 \/ 3 Members\)/i)).toBeInTheDocument();
    expect(screen.getByText('PENDING VERIFICATION')).toBeInTheDocument();
  });
});
