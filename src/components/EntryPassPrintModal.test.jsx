import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import QRCode from 'qrcode';
import Dashboard from '../screens/Dashboard';
import RegistrationDetailsPanel, { buildPassDisplayData } from '../components/RegistrationDetailsPanel';
import EntryPassPrintModal from '../components/EntryPassPrintModal';
import * as AuthContext from '../context/AuthContext';
import * as ThemeContext from '../context/ThemeContext';
import * as supabaseClientModule from '../lib/supabaseClient';
import { getPublicSiteUrl, PUBLIC_SITE_URL } from '../lib/siteConfig';

describe('Dashboard Verified Details & Entry Pass Print Flow', () => {
  const origIO = window.IntersectionObserver;
  const origRO = window.ResizeObserver;
  const origGetContext = HTMLCanvasElement.prototype.getContext;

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
  });

  afterEach(() => {
    jest.restoreAllMocks();
    document.body.classList.remove('printing-entry-pass');
  });

  function setupDashboardMocks({ registrations = [], joined_registrations = [] }) {
    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({
      isLight: false,
      toggleTheme: jest.fn(),
    });

    const profile = {
      id: 'user-1',
      role: 'participant',
      email: 'aashutosh@bcebhagalpur.ac.in',
      full_name: 'Aashutosh Kumar',
      roll_number: '23104012',
      phone: '9876543210',
      college: 'Bhagalpur College of Engineering, Bhagalpur',
      branch: 'Computer Science & Engineering',
      year_of_study: '3rd Year',
      is_active: true,
      has_paid_first_pass: true,
    };

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt-1', user: { id: 'user-1', email: profile.email } },
      user: { id: 'user-1', email: profile.email },
      profile,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      profile,
      registrations,
      joined_registrations,
      has_paid_first_pass: true,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      payment_details: { configured: true, bank_name: 'SBI', account_number: '123456', ifsc_code: 'SBIN0001' },
    });
  }

  test('displays full filled registration details when VERIFIED and opens Official Entry Pass Print Modal', async () => {
    const qrSpy = jest.spyOn(QRCode, 'toDataURL').mockResolvedValue('data:image/png;base64,MOCKQR');
    const printSpy = jest.spyOn(window, 'print').mockImplementation(() => {});

    setupDashboardMocks({
      registrations: [
        {
          id: 'reg-ver-1',
          pass_code: 'TR27-A7C822BBD2',
          team_name: 'rox',
          full_name: 'Aashutosh Kumar',
          roll_number: '23104012',
          phone: '9876543210',
          college: 'Bhagalpur College of Engineering, Bhagalpur',
          branch: 'Computer Science & Engineering',
          year_of_study: '3rd Year',
          primary_arena_id: 'build-it',
          primary_competition: {
            id: 'build-it',
            title: 'BUILD IT — Tower Challenge',
            venue: 'Civil Block Lawn',
            event_date: 'Jan 17, 2027',
            event_time: '10:00 AM',
            fee_inr: 250,
          },
          arenas: [
            {
              competition_id: 'build-it',
              is_primary: true,
              fee_snapshot_inr: 250,
              team_name: 'rox',
              team_size: 2,
              competition: { id: 'build-it', title: 'BUILD IT — Tower Challenge' },
            },
            {
              competition_id: 'hackathon',
              is_primary: false,
              fee_snapshot_inr: 100,
              team_name: 'rox-hack',
              team_size: 2,
              competition: { id: 'hackathon', title: 'The Limited-AI Hackathon', venue: 'CSE Lab' },
            },
          ],
          team_size: 2,
          accommodation_id: 'lodging',
          primary_fee_snapshot_inr: 250,
          additional_fee_snapshot_inr: 100,
          accommodation_fee_snapshot_inr: 50,
          computed_total_inr: 400,
          status: 'VERIFIED',
          created_at: '2026-12-06T10:00:00.000Z',
          members: [
            { id: 'm-1', full_name: 'Rohan Raj', roll_number: '23104099', payment_status: 'VERIFIED' },
          ],
          payments: [
            {
              id: 'pay-1',
              utr_number: '125422222222',
              status: 'VERIFIED',
              submitted_at: '2026-12-06T10:05:00.000Z',
              verified_at: '2026-12-06T11:30:00.000Z',
            },
          ],
        },
      ],
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Verified Pass & Filled Details/i)).toBeInTheDocument();
    expect(screen.getAllByText('23104012').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('9876543210')).toBeInTheDocument();
    expect(screen.getByText('Computer Science & Engineering')).toBeInTheDocument();
    expect(screen.getByText('3rd Year')).toBeInTheDocument();
    expect(screen.getByText('Bhagalpur College of Engineering, Bhagalpur')).toBeInTheDocument();
    expect(screen.getByText(/Civil Block Lawn • Jan 17, 2027 • 10:00 AM/i)).toBeInTheDocument();
    expect(screen.getAllByText('Rohan Raj').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Print Pass/i }));

    expect(await screen.findByText(/Official Entry Pass Preview/i)).toBeInTheDocument();
    expect(document.body.classList.contains('printing-entry-pass')).toBe(true);
    await waitFor(() => {
      expect(qrSpy).toHaveBeenCalled();
      expect(qrSpy.mock.calls[0][0]).toBe(`${PUBLIC_SITE_URL}/verify/TR27-A7C822BBD2`);
      expect(screen.getByAltText('QR code for TR27-A7C822BBD2')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Print \/ Save PDF/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Close Pass Preview/i }));
    await waitFor(() => {
      expect(document.body.classList.contains('printing-entry-pass')).toBe(false);
    });
  });

  test('supports toggling filled details on non-verified registrations and printing verified joined passes', async () => {
    jest.spyOn(QRCode, 'toDataURL').mockResolvedValue('data:image/png;base64,MOCKQR2');

    setupDashboardMocks({
      registrations: [
        {
          id: 'reg-pend-1',
          pass_code: 'TR27-PEND99',
          team_name: 'pending-squad',
          full_name: 'Aashutosh Kumar',
          roll_number: '23104012',
          phone: '9876543210',
          college: 'Bhagalpur College of Engineering, Bhagalpur',
          branch: 'CSE',
          year_of_study: '3rd Year',
          primary_arena_id: 'hackathon',
          primary_competition: { title: 'The Limited-AI Hackathon' },
          team_size: 1,
          accommodation_id: 'none',
          computed_total_inr: 250,
          status: 'PENDING_PAYMENT',
          payments: [],
        },
      ],
      joined_registrations: [
        {
          id: 'reg-join-1',
          pass_code: 'TR27-JOIN77',
          team_name: 'alpha',
          full_name: 'Team Leader Name',
          primary_arena_id: 'build-it',
          primary_competition: { title: 'BUILD IT — Tower Challenge' },
          team_size: 2,
          accommodation_id: 'none',
          member_id: 'mem-77',
          member_fee_inr: 100,
          member_payment_status: 'VERIFIED',
          member_utr_number: '998877665544',
          member_verified_at: '2026-12-06T12:00:00.000Z',
          members: [{ id: 'mem-77', full_name: 'Aashutosh Kumar', roll_number: '23104012', payment_status: 'VERIFIED' }],
        },
      ],
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    // Non-verified card keeps details collapsed initially
    expect(await screen.findByText('TR27-PEND99')).toBeInTheDocument();
    expect(screen.queryByText(/Submitted Registration Details/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /View Filled Details/i }));
    expect(screen.getByText(/Submitted Registration Details/i)).toBeInTheDocument();

    // Joined verified pass shows filled details and Print Pass button
    expect(screen.getAllByText('998877665544').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Print Pass/i })).toBeInTheDocument();
  });

  test('team leader can remove unverified members but has no remove access for VERIFIED members', async () => {
    const profile = {
      id: 'leader-1',
      role: 'participant',
      email: 'leader@bcebhagalpur.ac.in',
      full_name: 'Ravi Kumar',
      roll_number: '26668',
      phone: '9876543210',
      college: 'Bhagalpur College of Engineering, Bhagalpur',
      branch: 'CSE',
      year_of_study: '3rd Year',
      is_active: true,
      has_paid_first_pass: true,
    };

    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({
      isLight: false,
      toggleTheme: jest.fn(),
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt-leader', user: { id: 'leader-1', email: profile.email } },
      user: { id: 'leader-1', email: profile.email },
      profile,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    const initialReg = {
      id: 'reg-team-1',
      pass_code: 'TR27-D0FB33424F',
      team_name: 'rox',
      full_name: 'Ravi Kumar',
      roll_number: '26668',
      primary_arena_id: 'rc-plane',
      primary_competition: { title: 'The RC Plane Challenge' },
      team_size: 3,
      accommodation_id: 'none',
      computed_total_inr: 100,
      status: 'VERIFIED',
      members: [
        { id: 'mem-verified', full_name: 'Aashutosh Kumar', roll_number: '26665', payment_status: 'VERIFIED' },
        { id: 'mem-rejected', full_name: 'Aashu Mishra', roll_number: '285555', payment_status: 'REJECTED' },
      ],
      payments: [{ id: 'pay-1', utr_number: '222552222222', status: 'VERIFIED' }],
    };

    const updatedReg = {
      ...initialReg,
      members: [initialReg.members[0]],
    };

    let calls = 0;
    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts) => {
      if (fn === 'get-my-registrations') {
        calls += 1;
        return {
          profile,
          registrations: [calls <= 1 ? initialReg : updatedReg],
          joined_registrations: [],
          has_paid_first_pass: true,
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '123456', ifsc_code: 'SBIN0001' },
        };
      }
      if (fn === 'join-registration' && opts?.method === 'DELETE') {
        return { removed: { removed_member_id: 'mem-rejected' } };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const verifiedMatches = await screen.findAllByText('Aashutosh Kumar');
    expect(verifiedMatches.length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Aashu Mishra').length).toBeGreaterThanOrEqual(1);

    // Leader must NOT have a Remove button for VERIFIED member
    expect(screen.queryByRole('button', { name: /Remove Aashutosh Kumar/i })).not.toBeInTheDocument();

    // Leader DOES have a Remove button for unverified/rejected member
    const removeBtn = screen.getByRole('button', { name: /Remove Aashu Mishra/i });
    fireEvent.click(removeBtn);

    expect(await screen.findByText(/Remove Unverified Member/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm Remove/i }));

    await waitFor(() => {
      expect(edgeSpy).toHaveBeenCalledWith('join-registration', {
        method: 'DELETE',
        body: {
          registration_id: 'reg-team-1',
          member_id: 'mem-rejected',
        },
      });
    });

    await waitFor(() => {
      expect(screen.queryByText('Aashu Mishra')).not.toBeInTheDocument();
    });
  });

  test('displays joined member own individual stay plan, days, and fee breakdown on details and print pass', async () => {
    jest.spyOn(QRCode, 'toDataURL').mockResolvedValue('data:image/png;base64,MOCKQR3');

    setupDashboardMocks({
      joined_registrations: [
        {
          id: 'reg-join-stay-1',
          pass_code: 'TR27-STAY88',
          team_name: 'stay-squad',
          full_name: 'Leader One',
          primary_arena_id: 'build-it',
          primary_competition: {
            id: 'build-it',
            title: 'BUILD IT — Tower Challenge',
            venue: 'Civil Block Lawn',
          },
          team_size: 4,
          accommodation_id: 'none',
          accommodation_days: 1,
          member_id: 'mem-stay-88',
          member_event_fee_inr: 100,
          member_accommodation_id: 'both',
          member_accommodation_days: 3,
          member_accommodation_fee_inr: 525,
          member_fee_inr: 625,
          member_payment_status: 'VERIFIED',
          member_utr_number: '112233445566',
          member_verified_at: '2026-12-06T12:00:00.000Z',
          members: [
            {
              id: 'mem-stay-88',
              full_name: 'Aashutosh Kumar',
              roll_number: '23104012',
              payment_status: 'VERIFIED',
              accommodation_id: 'both',
              accommodation_days: 3,
            },
          ],
        },
      ],
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText('TR27-STAY88')).toBeInTheDocument();
    expect(screen.getAllByText(/Stay \+ Mess · 3 Days/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/₹625 \(Event ₹100 \+ Stay ₹525\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Print Pass/i }));
    expect(await screen.findByText(/Official Entry Pass Preview/i)).toBeInTheDocument();
    expect(screen.getByText(/Join ₹100 \+ Stay ₹525/i)).toBeInTheDocument();
  });

  test('renders per-member mess/stay choices, fees, and accommodation payment status in details panel and print pass', () => {
    const passData = buildPassDisplayData({
      reg: {
        id: 'reg-ind-1',
        pass_code: 'TR27-INDIV01',
        team_name: 'Solo & Team',
        full_name: 'Leader Name',
        roll_number: '24001',
        primary_arena_id: 'generalquiz',
        primary_competition: { title: 'General Quiz Challenge' },
        team_size: 2,
        accommodation_id: 'both',
        accommodation_payment_mode: 'individual',
        leader_wants_mess: true,
        leader_wants_stay: true,
        leader_accommodation_fee_inr: 175,
        leader_accommodation_payment_status: 'verified',
        computed_total_inr: 250,
        status: 'VERIFIED',
        members: [
          {
            id: 'm1',
            full_name: 'Member Stay',
            roll_number: '24002',
            payment_status: 'VERIFIED',
            wants_mess: false,
            wants_stay: true,
            accommodation_fee_inr: 50,
            accommodation_payment_status: 'submitted',
          },
          {
            id: 'm2',
            full_name: 'Unverified Guest',
            roll_number: '24099',
            payment_status: 'PENDING_PAYMENT',
            wants_mess: false,
            wants_stay: false,
          },
        ],
      },
      isJoined: false,
    });

    render(
      <>
        <RegistrationDetailsPanel details={passData} />
        <EntryPassPrintModal passData={passData} onClose={jest.fn()} />
      </>,
    );

    expect(screen.getAllByText(/Stay \(Lodging\) Only/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/₹50/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Submitted/i).length).toBeGreaterThanOrEqual(1);
    // EntryPassPrintModal excludes unverified/pending/rejected members from the confirmed Team Roster
    expect(screen.getByText(/Team Roster \(2 \/ 2 Members\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Unverified Join Requests — Not Part of Team Until Verified \(1\)/i)).toBeInTheDocument();
  });

  test('getPublicSiteUrl defaults to technoritibce.in and honors REACT_APP_SITE_URL override without trailing slash', () => {
    const prev = process.env.REACT_APP_SITE_URL;
    try {
      delete process.env.REACT_APP_SITE_URL;
      expect(getPublicSiteUrl()).toBe('https://technoritibce.in');
      process.env.REACT_APP_SITE_URL = 'https://custom.technoritibce.in/';
      expect(getPublicSiteUrl()).toBe('https://custom.technoritibce.in');
    } finally {
      if (prev === undefined) {
        delete process.env.REACT_APP_SITE_URL;
      } else {
        process.env.REACT_APP_SITE_URL = prev;
      }
    }
  });
});
