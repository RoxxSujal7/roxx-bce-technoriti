import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../screens/Dashboard';
import Register from '../screens/Register';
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

describe('Prevent duplicate team join or re-registration for the same event', () => {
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

  const completeProfile = {
    id: 'user-dup-1',
    role: 'participant',
    email: 'user@bcebhagalpur.ac.in',
    full_name: 'Aashutosh Kumar',
    roll_number: '23104012',
    phone: '9876543210',
    college: 'Bhagalpur College of Engineering, Bhagalpur',
    branch: 'CSE',
    year_of_study: '3rd Year',
    is_active: true,
    has_paid_first_pass: false,
  };

  function mockAuthAndTheme() {
    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({
      isLight: false,
      toggleTheme: jest.fn(),
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      registrationOpen: true,
      registrationStatusLoading: false,
      signupOpen: true,
      signinOpen: true,
      session: { access_token: 'jwt-dup', user: { id: completeProfile.id, email: completeProfile.email } },
      user: { id: completeProfile.id, email: completeProfile.email },
      profile: completeProfile,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(completeProfile),
      signOut: jest.fn(),
    });
  }

  test('Dashboard blocks joining another team for an event the user already joined and opens payment directly for existing unpaid team', async () => {
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';
    mockAuthAndTheme();

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts = {}) => {
      if (fn === 'get-my-registrations') {
        return {
          profile: completeProfile,
          registrations: [],
          joined_registrations: [
            {
              id: 'reg-existing-1',
              pass_code: 'TR27-ALPHA1',
              team_name: 'Alpha',
              full_name: 'Leader Alpha',
              primary_arena_id: 'hackathon',
              primary_competition: { id: 'hackathon', title: 'The Limited-AI Hackathon' },
              team_size: 4,
              accommodation_id: 'none',
              member_id: 'mem-1',
              member_fee_inr: 250,
              member_payment_status: 'PENDING_PAYMENT',
              members: [],
            },
          ],
          has_paid_first_pass: false,
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100, registration_open: true },
          payment_details: {
            configured: true,
            bank_name: 'State Bank of India',
            account_number: '112233445566',
            ifsc_code: 'SBIN0001234',
          },
        };
      }
      if (fn === 'join-registration' && opts.body?.action === 'preview') {
        if (opts.body.pass_code === 'TR27-BETA22') {
          return {
            matches: [
              {
                registration_id: 'reg-other-2',
                pass_code: 'TR27-BETA22',
                team_name: 'Beta Squad',
                leader_name: 'Leader Two',
                primary_arena_id: 'hackathon',
                competition_title: 'The Limited-AI Hackathon',
                team_size: 4,
                occupied_slots: 1,
                remaining_slots: 3,
                your_fee_inr: 250,
                already_joined: false,
                already_in_event: true,
                conflicting_event_title: 'The Limited-AI Hackathon',
                is_leader: false,
                can_join: false,
                additional_arenas: [],
              },
            ],
            payment_details: { configured: true, bank_name: 'State Bank of India', account_number: '112233445566', ifsc_code: 'SBIN0001234' },
          };
        }
        return {
          matches: [
            {
              registration_id: 'reg-existing-1',
              pass_code: 'TR27-ALPHA1',
              team_name: 'Alpha',
              leader_name: 'Leader Alpha',
              primary_arena_id: 'hackathon',
              competition_title: 'The Limited-AI Hackathon',
              team_size: 4,
              occupied_slots: 2,
              remaining_slots: 2,
              your_fee_inr: 250,
              already_joined: true,
              already_in_event: false,
              member_payment_status: 'PENDING_PAYMENT',
              is_leader: false,
              can_join: false,
              additional_arenas: [],
            },
          ],
          payment_details: { configured: true, bank_name: 'State Bank of India', account_number: '112233445566', ifsc_code: 'SBIN0001234' },
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const codeInput = await screen.findByLabelText(/Team invite code/i);

    // 1. Typing another team's code for the same event shows "Already in ..." and blocks joining
    fireEvent.change(codeInput, { target: { value: 'TR27-BETA22' } });
    expect(await screen.findByText(/Already in The Limited-AI Hackathon/i, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Join & Pay/i })).not.toBeInTheDocument();

    // Submitting manually with the conflicting code shows explicit error without calling join POST
    fireEvent.click(screen.getByRole('button', { name: /^Join Team$/i }));
    expect(await screen.findByText(/cannot join another team for the same event/i, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(edgeSpy).not.toHaveBeenCalledWith('join-registration', {
      method: 'POST',
      body: { pass_code: 'TR27-BETA22' },
    });

    // 2. Typing existing unpaid team code lets user open payment modal directly without re-calling join POST
    fireEvent.change(codeInput, { target: { value: 'TR27-ALPHA1' } });
    const payNowBtn = await screen.findByRole('button', { name: /Pay ₹250 Now/i }, { timeout: 3000 });
    fireEvent.click(payNowBtn);
    expect(await screen.findByText(/Submit Payment UTR • TR27-ALPHA1/i, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(edgeSpy).not.toHaveBeenCalledWith('join-registration', {
      method: 'POST',
      body: { pass_code: 'TR27-ALPHA1' },
    });
  }, 15000);

  test('Register clears preselected deep-linked event and locks VERIFIED events, while unverified/rejected events remain available', async () => {
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';
    mockAuthAndTheme();

    jest.spyOn(supabaseClientModule, 'fetchPublicCompetitionsCatalog').mockResolvedValue({ data: [], error: null });
    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn) => {
      if (fn === 'get-my-registrations') {
        return {
          registrations: [
            {
              id: 'reg-unverified-1',
              pass_code: 'TR27-UNVER1',
              primary_arena_id: 'rcplane',
              primary_competition: { id: 'rcplane', title: 'The RC Plane Challenge' },
              status: 'PENDING_PAYMENT',
              arenas: [],
            },
          ],
          joined_registrations: [
            {
              id: 'reg-joined-1',
              pass_code: 'TR27-ALPHA1',
              primary_arena_id: 'hackathon',
              primary_competition: { id: 'hackathon', title: 'The Limited-AI Hackathon' },
              member_payment_status: 'VERIFIED',
              arenas: [],
            },
            {
              id: 'reg-joined-rejected',
              pass_code: 'TR27-REJ1',
              primary_arena_id: 'build-it',
              primary_competition: { id: 'build-it', title: 'BUILD IT — Tower Challenge' },
              member_payment_status: 'REJECTED',
              arenas: [],
            },
          ],
        };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/register?arena=hackathon']}>
        <Register />
      </MemoryRouter>,
    );

    // Advance from Step 1 (Profile) to Step 2 (Competition Selection)
    const nextBtn = await screen.findByRole('button', { name: /Next/i });
    await waitFor(() => expect(nextBtn).toBeEnabled());
    fireEvent.click(nextBtn);

    expect(
      await screen.findByText(/already registered or part of a team for The Limited-AI Hackathon/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Events you already registered or joined \(1\) are locked/i)).toBeInTheDocument();

    // Open Primary Competition dropdown and verify VERIFIED Hackathon is disabled, while unverified RC Plane / Build It are selectable
    const primaryCombo = screen.getByRole('combobox', { name: /Primary Competition/i });
    fireEvent.click(primaryCombo);
    const hackathonOpt = await screen.findByRole('option', { name: /The Limited-AI Hackathon — Already Joined/i });
    expect(hackathonOpt).toBeDisabled();
    const mazeSolverOpt = await screen.findByRole('option', { name: /The Maze Solver/i });
    expect(mazeSolverOpt).toBeEnabled();
  }, 15000);

  test('saves only on Save & Pay, shows itemized fee breakdown, and updates same draft on Back without false team conflict', async () => {
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';
    supabaseClientModule.__setMockConfigured(true);
    mockAuthAndTheme();

    jest.spyOn(supabaseClientModule, 'fetchPublicCompetitionsCatalog').mockResolvedValue({ data: [], error: null });
    const checkTeamSpy = jest.spyOn(supabaseClientModule, 'checkTeamNameAvailability').mockResolvedValue({
      available: true,
      conflicting_competition_ids: [],
    });

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts) => {
      if (fn === 'get-my-registrations') {
        return {
          registrations: [],
          joined_registrations: [],
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '11223344', ifsc_code: 'SBIN0001234' },
        };
      }
      if (fn === 'create-registration') {
        return {
          registration: {
            id: 'reg-draft-99',
            pass_code: 'TR27-DRAFT99',
            full_name: completeProfile.full_name,
            team_name: 'Byte Runners',
            primary_arena_id: 'hackathon',
            team_size: 4,
            accommodation_id: 'mess',
            accommodation_days: 3,
            computed_total_inr: 625,
            status: 'PENDING_PAYMENT',
            arenas: [{ competition_id: 'hackathon', is_primary: true, team_size: 4, team_name: 'Byte Runners' }],
          },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '11223344', ifsc_code: 'SBIN0001234' },
        };
      }
      if (fn === 'update-registration') {
        return {
          registration: {
            id: 'reg-draft-99',
            pass_code: 'TR27-DRAFT99',
            full_name: completeProfile.full_name,
            team_name: 'Byte Runners',
            primary_arena_id: 'hackathon',
            team_size: 4,
            accommodation_id: 'lodging',
            accommodation_days: 2,
            computed_total_inr: 350,
            status: 'PENDING_PAYMENT',
            arenas: [{ competition_id: 'hackathon', is_primary: true, team_size: 4, team_name: 'Byte Runners' }],
            ...opts?.body,
          },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '11223344', ifsc_code: 'SBIN0001234' },
        };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/register?arena=hackathon&plan=mess']}>
        <Register />
      </MemoryRouter>,
    );

    // Step 1 -> Step 2
    fireEvent.click(await screen.findByRole('button', { name: /Next/i }));
    await screen.findByText(/02 \/\/ Arena Selection/i);
    fireEvent.change(screen.getByLabelText(/^Team Name \*$/i), { target: { value: 'Byte Runners' } });
    await screen.findByText(/Available in The Limited-AI Hackathon/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    // Step 3 -> select 3 Days for Mess Only (3 * 125 = 375) -> Step 4
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByRole('button', { name: /^3 Days$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    // Step 4 shows itemized fee breakdown without having saved to DB yet
    expect(await screen.findByText(/Itemized Fee Breakdown/i)).toBeInTheDocument();
    expect(screen.getByText(/First Pass Fee/i)).toBeInTheDocument();
    expect(screen.getByText(/Your Campus Stay · Mess Dining Only/i)).toBeInTheDocument();
    expect(screen.getByText(/₹125\/day × 3 days/i)).toBeInTheDocument();
    expect(screen.getByText(/Applies to you only/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i })).toHaveTextContent('Save & Pay ₹625');
    expect(edgeSpy).not.toHaveBeenCalledWith('create-registration', expect.anything());

    // Clicking Save & Pay creates draft and opens checkout modal with Fee Breakdown
    fireEvent.click(screen.getByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i }));
    await waitFor(() => expect(edgeSpy).toHaveBeenCalledWith('create-registration', expect.anything()));
    expect(await screen.findByText(/^Fee Breakdown$/i)).toBeInTheDocument();

    // Pay Later -> Back -> switching stay plan updates existing draft via PATCH and excludes draft id on team check
    fireEvent.click(await screen.findByRole('button', { name: /Pay Later/i }));
    expect(await screen.findByText(/Editing Saved Registration \(TR27-DRAFT99\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByText(/Lodging Only/i));
    fireEvent.click(screen.getByRole('button', { name: /^2 Days$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Back/i }));
    await waitFor(() => {
      expect(checkTeamSpy).toHaveBeenLastCalledWith('Byte Runners', ['hackathon'], 'reg-draft-99');
    });

    // Advance back to Step 4 and click Update & Pay -> calls update-registration (PATCH), NOT create-registration again
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    const updateBtn = screen.getByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i });
    expect(updateBtn).toHaveTextContent('Update & Pay ₹350');
    fireEvent.click(updateBtn);

    await waitFor(() => {
      expect(edgeSpy).toHaveBeenCalledWith(
        'update-registration',
        expect.objectContaining({
          method: 'PATCH',
          body: expect.objectContaining({
            registration_id: 'reg-draft-99',
            accommodation_id: 'lodging',
            accommodation_days: 2,
          }),
        }),
      );
    });
    expect(edgeSpy.mock.calls.filter(([fn]) => fn === 'create-registration')).toHaveLength(1);
  }, 15000);
});
