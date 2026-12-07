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
      if (name === 'get-admin-registrations') {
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
            first_team_fee_inr: 300,
            repeat_team_fee_inr: 120,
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
  }

  test('auto-dismisses success notice after timeout and allows manual dismissal', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    setupAdminMocks();

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    const compBtn = await screen.findByRole('button', { name: /Competitions & Tariffs/i });
    fireEvent.click(compBtn);

    fireEvent.change(await screen.findByLabelText(/First Pass Fee \(INR\)/i), { target: { value: '300' } });
    fireEvent.change(screen.getByLabelText(/Repeat Pass Fee \(INR\)/i), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Pass Pricing/i }));

    expect(
      await screen.findByText(/Updated global pass pricing \(1st Pass: ₹300, Repeat Pass: ₹120\)/i),
    ).toBeInTheDocument();

    // Advance past 4500ms auto-dismiss duration
    act(() => {
      jest.advanceTimersByTime(4600);
    });

    await waitFor(() => {
      expect(
        screen.queryByText(/Updated global pass pricing \(1st Pass: ₹300, Repeat Pass: ₹120\)/i),
      ).not.toBeInTheDocument();
    });

    // Trigger again and test manual dismiss button
    fireEvent.click(screen.getByRole('button', { name: /Save Pass Pricing/i }));
    expect(
      await screen.findByText(/Updated global pass pricing \(1st Pass: ₹300, Repeat Pass: ₹120\)/i),
    ).toBeInTheDocument();

    const dismissBtns = screen.getAllByRole('button', { name: /Dismiss notification/i });
    fireEvent.click(dismissBtns[0]);

    expect(
      screen.queryByText(/Updated global pass pricing \(1st Pass: ₹300, Repeat Pass: ₹120\)/i),
    ).not.toBeInTheDocument();
  }, 15000);
});
