import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Admin from '../screens/Admin';
import * as AuthContext from '../context/AuthContext';
import * as ThemeContext from '../context/ThemeContext';
import * as supabaseClientModule from '../lib/supabaseClient';

describe('Admin transient success notifications', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function setupAdminMocks() {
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

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (name) => {
      if (name === 'admin-list-registrations') {
        return {
          registrations: [],
          total: 0,
          metrics: {},
          audit_logs: [],
          audit_pagination: { page: 1, limit: 30, total: 0, total_pages: 1 },
          competitions: [{ id: 'robowar', title: 'RoboWar', is_active: true }],
          accommodation_plans: [],
        };
      }
      if (name === 'admin-manage-catalog') {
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
      if (name === 'admin-manage-staff') {
        return { staff: [], assignments: [] };
      }
      if (name === 'admin-manage-documents') {
        return { documents: [] };
      }
      return {};
    });
  }

  test('auto-dismisses success notice after timeout and allows manual dismissal', async () => {
    jest.useFakeTimers();
    setupAdminMocks();

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    // Navigate to Settings & Gates where registration gate toggle lives
    const settingsBtn = await screen.findByRole('button', { name: /Settings & Gates/i });
    fireEvent.click(settingsBtn);

    const toggleSwitch = await screen.findByRole('switch', { name: /Website Registrations & New Sign-Ups/i });
    fireEvent.click(toggleSwitch);

    expect(
      await screen.findByText(/Registrations & new account sign-ups are now/i),
    ).toBeInTheDocument();

    // Advance past 4500ms auto-dismiss duration
    act(() => {
      jest.advanceTimersByTime(4600);
    });

    await waitFor(() => {
      expect(
        screen.queryByText(/Registrations & new account sign-ups are now/i),
      ).not.toBeInTheDocument();
    });

    // Trigger again and test manual dismiss button
    fireEvent.click(toggleSwitch);
    expect(
      await screen.findByText(/Registrations & new account sign-ups are now/i),
    ).toBeInTheDocument();

    const dismissBtns = screen.getAllByRole('button', { name: /Dismiss notification/i });
    fireEvent.click(dismissBtns[0]);

    expect(
      screen.queryByText(/Registrations & new account sign-ups are now/i),
    ).not.toBeInTheDocument();
  });
});
