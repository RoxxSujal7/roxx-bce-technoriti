import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Admin from '../screens/Admin';
import * as AuthContext from '../context/AuthContext';
import * as ThemeContext from '../context/ThemeContext';
import * as supabaseClientModule from '../lib/supabaseClient';

const SAMPLE_USERS = [
  {
    id: 'user-1',
    email: 'leader@bcebhagalpur.ac.in',
    full_name: 'Ravi Kumar',
    roll_number: '23CS01',
    phone: '9876543210',
    college: 'BCE Bhagalpur',
    branch: 'CSE',
    year_of_study: '3rd Year',
    role: 'participant',
    is_active: true,
    has_paid_first_pass: true,
    first_pass_verified_at: '2026-12-01T10:00:00.000Z',
    created_at: '2026-11-20T09:00:00.000Z',
    last_sign_in_at: '2026-12-07T08:30:00.000Z',
    auth_provider: 'google',
    owned_registrations: [
      {
        id: 'reg-1',
        pass_code: 'TR27-PASS1',
        team_name: 'AlphaBots',
        primary_arena_id: 'robowar',
        team_size: 3,
        computed_total_inr: 250,
        status: 'verified',
        primary_competition: { id: 'robowar', title: 'RoboWar' },
        arenas: [{ competition_id: 'robowar', competition: { id: 'robowar', title: 'RoboWar' } }],
        members: [
          {
            id: 'mem-1',
            member_name: 'Aman Verma',
            member_roll_number: '23CS02',
            payment_status: 'verified',
          },
        ],
      },
    ],
    joined_teams: [
      {
        id: 'join-1',
        registration_id: 'reg-9',
        fee_inr: 100,
        payment_status: 'pending',
        utr_number: 'UTR999888',
        joined_at: '2026-12-05T11:00:00.000Z',
        verified_at: null,
        registration: {
          id: 'reg-9',
          pass_code: 'TR27-JOIN9',
          team_name: 'CodeCrusaders',
          primary_arena_id: 'hackathon',
          status: 'submitted',
          primary_competition: { id: 'hackathon', title: 'Hackathon' },
        },
      },
    ],
    coordinator_assignments: [],
    participating_events: [
      {
        competition_id: 'robowar',
        title: 'RoboWar',
        participation_role: 'Team Leader',
        pass_code: 'TR27-PASS1',
        team_name: 'AlphaBots',
        status: 'verified',
      },
      {
        competition_id: 'hackathon',
        title: 'Hackathon',
        participation_role: 'Team Member',
        pass_code: 'TR27-JOIN9',
        team_name: 'CodeCrusaders',
        status: 'pending',
      },
    ],
  },
  {
    id: 'user-2',
    email: 'coord@bcebhagalpur.ac.in',
    full_name: 'Neha Singh',
    roll_number: '22EC14',
    phone: '9123456789',
    college: 'BCE Bhagalpur',
    branch: 'ECE',
    year_of_study: '4th Year',
    role: 'coordinator',
    is_active: true,
    has_paid_first_pass: false,
    first_pass_verified_at: null,
    created_at: '2026-11-15T09:00:00.000Z',
    last_sign_in_at: '2026-12-06T16:15:00.000Z',
    auth_provider: 'email',
    owned_registrations: [],
    joined_teams: [],
    coordinator_assignments: [
      {
        id: 'ca-1',
        competition_id: 'tech-quiz',
        competition: { id: 'tech-quiz', title: 'Tech Quiz' },
      },
    ],
    participating_events: [],
  },
];

describe('Admin Users Directory & UserInfo drawer', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function setupMocks() {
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
      session: { access_token: 'jwt-admin', user: { id: 'admin-1', email: profile.email } },
      user: { id: 'admin-1', email: profile.email },
      profile,
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }],
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshMfaState: jest.fn().mockResolvedValue({ aal: { currentLevel: 'aal2' }, factors: [] }),
      refreshRegistrationOpen: jest.fn().mockResolvedValue(true),
      signOut: jest.fn(),
    });

    const callSpy = jest
      .spyOn(supabaseClientModule, 'callEdgeFunction')
      .mockImplementation(async (name, options = {}) => {
        if (name === 'get-admin-registrations') {
          if (options?.query?.view === 'users') {
            return {
              users: SAMPLE_USERS,
              pagination: { page: 1, limit: 25, total: SAMPLE_USERS.length, total_pages: 1 },
              summary: {
                total_users: 2,
                participants: 1,
                coordinators: 1,
                admins: 0,
                verified_first_pass: 1,
              },
            };
          }
          return {
            registrations: [],
            total: 0,
            metrics: {},
            audit_logs: [],
            audit_pagination: { page: 1, limit: 30, total: 0, total_pages: 1 },
          };
        }
        if (name === 'manage-competitions') {
          return {
            competitions: [{ id: 'robowar', title: 'RoboWar', is_active: true }],
            accommodation_plans: [],
            pricing_settings: {
              first_team_fee_inr: 250,
              repeat_team_fee_inr: 100,
              registration_open: true,
              signup_open: true,
              signin_open: true,
            },
            payment_settings: null,
          };
        }
        if (name === 'manage-admins') {
          return { staff: [], assignments: [] };
        }
        return {};
      });

    return { callSpy };
  }

  test('loads Users tab from sidebar, filters users, and opens detailed UserInfo drawer', async () => {
    const { callSpy } = setupMocks();

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    const usersTabBtn = await screen.findByRole('button', { name: /^Users$/i });
    fireEvent.click(usersTabBtn);

    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith(
        'get-admin-registrations',
        expect.objectContaining({
          method: 'GET',
          query: expect.objectContaining({ view: 'users', page: 1, limit: 25 }),
        }),
      );
    });

    expect(await screen.findByText(/Users Directory & Participation/i)).toBeInTheDocument();
    expect((await screen.findAllByText('Ravi Kumar')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Neha Singh').length).toBeGreaterThan(0);
    expect(screen.getAllByText('RoboWar').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Hackathon').length).toBeGreaterThan(0);

    // Participation filter narrows down to Joined a Team (Ravi Kumar only)
    const activitySelect = screen.getByLabelText(/Filter by event participation/i);
    fireEvent.change(activitySelect, { target: { value: 'members' } });
    expect(screen.getAllByText('Ravi Kumar').length).toBeGreaterThan(0);
    expect(screen.queryByText('Neha Singh')).not.toBeInTheDocument();

    // Open full UserInfo drawer
    const detailsButtons = screen.getAllByRole('button', { name: /Details/i });
    fireEvent.click(detailsButtons[0]);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText('leader@bcebhagalpur.ac.in').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('Participating Competitions (2)')).toBeInTheDocument();
    expect(within(dialog).getByText('Created Registrations / Leader (1)')).toBeInTheDocument();
    expect(within(dialog).getByText('Joined as Team Member (1)')).toBeInTheDocument();
    expect(within(dialog).getByText(/Aman Verma/i)).toBeInTheDocument();
    expect(within(dialog).getAllByText(/TR27-JOIN9/i).length).toBeGreaterThan(0);

    // Switch filter to Assigned Coordinators and open Neha Singh's drawer
    fireEvent.click(within(dialog).getByRole('button', { name: /Close/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    fireEvent.change(activitySelect, { target: { value: 'coordinators' } });
    expect((await screen.findAllByText('Neha Singh')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: /Details/i })[0]);

    const coordDialog = await screen.findByRole('dialog');
    expect(within(coordDialog).getByText('Coordinator Assignments (1)')).toBeInTheDocument();
    expect(within(coordDialog).getByText('Tech Quiz')).toBeInTheDocument();

    // Gate Staff role option exists in Users Directory role filter and dispatches role=gate_staff
    fireEvent.click(within(coordDialog).getByRole('button', { name: /Close/i }));
    const roleSelect = screen.getByLabelText(/Filter by role/i);
    expect(within(roleSelect).getByRole('option', { name: 'Gate Staff' })).toBeInTheDocument();
    fireEvent.change(roleSelect, { target: { value: 'gate_staff' } });
    await waitFor(() => {
      expect(callSpy).toHaveBeenCalledWith(
        'get-admin-registrations',
        expect.objectContaining({
          method: 'GET',
          query: expect.objectContaining({ view: 'users', role: 'gate_staff', page: 1 }),
        }),
      );
    });
  });
});
