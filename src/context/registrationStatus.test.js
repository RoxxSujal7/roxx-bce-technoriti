import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as supabaseClientModule from '../lib/supabaseClient';
import * as AuthContext from './AuthContext';
import Register from '../screens/Register';

jest.mock('../lib/supabaseClient', () => {
  const actual = jest.requireActual('../lib/supabaseClient');
  let mockClient = {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
      getSession: async () => ({ data: { session: null }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: { message: 'offline' } }),
        }),
      }),
    }),
  };
  let mockConfigured = true;
  return {
    __esModule: true,
    ...actual,
    get isSupabaseConfigured() {
      return mockConfigured;
    },
    get supabase() {
      return mockClient;
    },
    __setMockClient: (client, configured = true) => {
      mockClient = client;
      mockConfigured = configured;
    },
  };
});

jest.mock('framer-motion', () => {
  const mockReact = require('react');
  const stripMotionProps = ({ initial, animate, exit, transition, variants, ...rest }) => rest;
  const cache = {};
  return {
    __esModule: true,
    AnimatePresence: ({ children }) => mockReact.createElement(mockReact.Fragment, null, children),
    motion: new Proxy(
      {},
      {
        get: (_, tag) => {
          if (!cache[tag]) {
            cache[tag] = ({ children, ...props }) =>
              mockReact.createElement(tag, stripMotionProps(props), children);
          }
          return cache[tag];
        },
      },
    ),
  };
});

jest.mock('../components/ui/themed-gravity-stars', () => ({
  ThemedGravityStars: ({ children }) => <div>{children}</div>,
}));

jest.mock('../components/Title_Jumbotron', () => () => <div />);

describe('Registration status fail-closed behavior', () => {
  const origFetch = global.fetch;
  const origEnvUrl = process.env.REACT_APP_SUPABASE_URL;
  const origEnvKey = process.env.REACT_APP_SUPABASE_ANON_KEY;

  beforeEach(() => {
    process.env.REACT_APP_SUPABASE_URL = 'https://example.supabase.co';
    process.env.REACT_APP_SUPABASE_ANON_KEY = 'anon-key';
    delete process.env.REACT_APP_REGISTRATION_OPEN;
  });

  afterEach(() => {
    global.fetch = origFetch;
    process.env.REACT_APP_SUPABASE_URL = origEnvUrl;
    process.env.REACT_APP_SUPABASE_ANON_KEY = origEnvKey;
    jest.restoreAllMocks();
  });

  test('fetchPublicRegistrationStatus fails closed on network error or missing row even when env var is unset', async () => {
    const actual = jest.requireActual('../lib/supabaseClient');
    global.fetch = jest.fn().mockRejectedValue(new Error('Network down'));

    const offlineRes = await actual.fetchPublicRegistrationStatus();
    expect(offlineRes.registrationOpen).toBe(false);
    expect(offlineRes.signupOpen).toBe(false);
    expect(offlineRes.fromServer).toBe(false);
    expect(offlineRes.error).toBeTruthy();

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [],
    });
    const missingRowRes = await actual.fetchPublicRegistrationStatus();
    expect(missingRowRes.registrationOpen).toBe(false);
    expect(missingRowRes.signupOpen).toBe(false);
    expect(missingRowRes.error).toBeTruthy();
  });

  test('AuthProvider treats status load error as closed until Retry succeeds', async () => {
    const fetchSpy = jest
      .spyOn(supabaseClientModule, 'fetchPublicRegistrationStatus')
      .mockResolvedValueOnce({
        registrationOpen: false,
        signupOpen: false,
        signinOpen: true,
        prizesVisible: false,
        registrationClosesAt: null,
        fromServer: false,
        error: new Error('timeout'),
      })
      .mockResolvedValueOnce({
        registrationOpen: true,
        signupOpen: true,
        signinOpen: true,
        prizesVisible: false,
        registrationClosesAt: null,
        fromServer: true,
        error: null,
      });

    function Probe() {
      const ctx = AuthContext.useAuth();
      return (
        <div>
          <span data-testid="reg-open">{String(ctx.registrationOpen)}</span>
          <span data-testid="reg-err">{String(ctx.registrationStatusError || '')}</span>
          <button type="button" onClick={() => ctx.refreshRegistrationStatus()}>
            Retry Status
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter>
        <AuthContext.AuthProvider>
          <Probe />
        </AuthContext.AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('reg-open')).toHaveTextContent('false');
      expect(screen.getByTestId('reg-err')).not.toHaveTextContent(/^$/);
    });

    fireEvent.click(screen.getByRole('button', { name: /Retry Status/i }));

    await waitFor(() => {
      expect(screen.getByTestId('reg-open')).toHaveTextContent('true');
      expect(screen.getByTestId('reg-err')).toHaveTextContent(/^$/);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test('Register shows status verification error and Retry button instead of Open or Coming Soon', async () => {
    const retryMock = jest.fn().mockResolvedValue({ registrationOpen: true });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      session: null,
      profile: null,
      refreshProfile: jest.fn(),
      refreshRegistrationStatus: retryMock,
      registrationOpen: false,
      signupOpen: false,
      signinOpen: true,
      registrationStatusLoading: false,
      registrationStatusError: 'Unable to confirm registration status right now.',
    });

    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/Unable to confirm registration status/i);
    expect(screen.queryByText(/Registrations Open/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(retryMock).toHaveBeenCalledTimes(1);
  });
});
