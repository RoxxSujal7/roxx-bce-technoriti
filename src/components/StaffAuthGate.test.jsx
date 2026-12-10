import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import StaffAttendance from '../screens/StaffAttendance';
import StaffList from '../screens/StaffList';
import VerifyPass from '../screens/VerifyPass';
import AdminLogin from '../screens/AdminLogin';
import * as AuthContext from '../context/AuthContext';
import * as ThemeContext from '../context/ThemeContext';
import * as supabaseClientModule from '../lib/supabaseClient';

jest.mock('../lib/supabaseClient', () => {
  const actual = jest.requireActual('../lib/supabaseClient');
  let mockClient = actual.supabase;
  let mockConfigured = actual.isSupabaseConfigured;
  return {
    __esModule: true,
    ...actual,
    get isSupabaseConfigured() {
      return mockConfigured;
    },
    get supabase() {
      return mockClient;
    },
    __setMockSupabase: (next) => {
      mockClient = next;
      mockConfigured = Boolean(next);
    },
  };
});

function LocationProbe({ prefix }) {
  const loc = useLocation();
  return <div data-testid="loc-probe">{`${prefix}:${loc.pathname}${loc.search}`}</div>;
}

describe('Staff & VerifyPass MFA (aal2) + Coordinator redirect loop prevention (2.3)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockAuth(overrides = {}) {
    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({
      isLight: false,
      toggleTheme: jest.fn(),
    });
    return jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt-staff', user: { id: 'staff-1', email: 'staff@technoritibce.in' } },
      user: { id: 'staff-1', email: 'staff@technoritibce.in' },
      profile: { id: 'staff-1', role: 'admin', is_active: true, full_name: 'Staff User' },
      profileLoadError: false,
      mfaLoadError: false,
      needsMfaChallenge: false,
      isPasswordRecovery: false,
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }],
      signOut: jest.fn(),
      ...overrides,
    });
  }

  test('redirects MFA-enrolled staff at aal1 to /admin-login without calling verify-pass', async () => {
    mockAuth({
      aal: { currentLevel: 'aal1', nextLevel: 'aal2' },
      needsMfaChallenge: true,
    });
    const callSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({});

    const r1 = render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/staff" element={<StaffAttendance />} />
          <Route path="/admin-login" element={<LocationProbe prefix="LOGIN" />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('LOGIN:/admin-login?redirect=%2Fstaff');
    });
    r1.unmount();

    const r2 = render(
      <MemoryRouter initialEntries={['/staff/list']}>
        <Routes>
          <Route path="/staff/list" element={<StaffList />} />
          <Route path="/admin-login" element={<LocationProbe prefix="LOGIN" />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('LOGIN:/admin-login?redirect=%2Fstaff%2Flist');
    });
    r2.unmount();

    const r3 = render(
      <MemoryRouter initialEntries={['/verify/TR27-AABBCCDDEE']}>
        <Routes>
          <Route path="/verify/:code" element={<VerifyPass />} />
          <Route path="/admin-login" element={<LocationProbe prefix="LOGIN" />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('LOGIN:/admin-login?redirect=%2Fverify%2FTR27-AABBCCDDEE');
    });
    r3.unmount();

    expect(callSpy).not.toHaveBeenCalled();
  });

  test('fails closed on mfaLoadError across StaffAttendance, StaffList, and VerifyPass', async () => {
    mockAuth({ mfaLoadError: true });
    const callSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({});

    for (const [entry, el, path] of [
      ['/staff', <StaffAttendance />, '/staff'],
      ['/staff/list', <StaffList />, '/staff/list'],
      ['/verify/TR27-AABBCCDDEE', <VerifyPass />, '/verify/:code'],
    ]) {
      const view = render(
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path={path} element={el} />
          </Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByText(/Unable to Verify Access/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Sign Out/i })).toBeInTheDocument();
      view.unmount();
    }

    expect(callSpy).not.toHaveBeenCalled();
  });

  test('routes signed-in coordinator from /verify/:code and /admin-login?redirect=/verify/:code directly to /staff?code=... without looping', async () => {
    mockAuth({
      profile: { id: 'coord-1', role: 'coordinator', is_active: true, full_name: 'Coord User' },
    });
    const callSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({});

    const r1 = render(
      <MemoryRouter initialEntries={['/verify/TR27-AABBCCDDEE']}>
        <Routes>
          <Route path="/verify/:code" element={<VerifyPass />} />
          <Route path="/staff" element={<LocationProbe prefix="STAFF" />} />
          <Route path="/admin-login" element={<LocationProbe prefix="LOGIN" />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('STAFF:/staff?code=TR27-AABBCCDDEE');
    });
    r1.unmount();

    const r2 = render(
      <MemoryRouter initialEntries={['/admin-login?redirect=%2Fverify%2FTR27-AABBCCDDEE']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/verify/:code" element={<LocationProbe prefix="VERIFY" />} />
          <Route path="/staff" element={<LocationProbe prefix="STAFF" />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('loc-probe')).toHaveTextContent('STAFF:/staff?code=TR27-AABBCCDDEE');
    });
    r2.unmount();

    expect(callSpy).not.toHaveBeenCalled();
  });

  test('Google OAuth on /admin-login preserves ?redirect= and AuthProvider routes staff, gate_staff, MFA, and non-staff correctly (2.4)', async () => {
    const signInWithOAuth = jest.fn().mockResolvedValue({ error: null });
    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({ isLight: false, toggleTheme: jest.fn() });
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: null, nextLevel: null },
      mfaFactors: [],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });
    supabaseClientModule.__setMockSupabase({
      auth: { signInWithOAuth },
    });

    sessionStorage.clear();
    const r1 = render(
      <MemoryRouter initialEntries={['/admin-login?redirect=%2Fstaff%2Flist']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Continue with Google/i }));
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_REDIRECT_KEY)).toBe('/staff/list');
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_ORIGIN_KEY)).toBe('/admin-login');
    r1.unmount();

    // Open external redirect falls back to /admin
    sessionStorage.clear();
    const rEvil = render(
      <MemoryRouter initialEntries={['/admin-login?redirect=%2F%2Fevil.com']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Continue with Google/i }));
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledTimes(2));
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_REDIRECT_KEY)).toBe('/admin');
    rEvil.unmount();

    useAuthSpy.mockRestore();
    supabaseClientModule.__setMockSupabase(null);

    function AuthProbe() {
      const loc = useLocation();
      return <div data-testid="oauth-probe">{`${loc.pathname}${loc.search}`}</div>;
    }

    const runOAuthCallbackCase = async ({ role, target = '/staff/list', mfaNext = 'aal1', mfaCurrent = 'aal1' }) => {
      let authCb = null;
      const profileRow = { id: 'u-oauth', role, is_active: true, email: 'user@example.com' };
      const sessionObj = { access_token: 'jwt-1', user: { id: 'u-oauth', email: 'user@example.com' } };
      const authMock = {
        onAuthStateChange: jest.fn((cb) => {
          authCb = cb;
          return { data: { subscription: { unsubscribe: jest.fn() } } };
        }),
        getSession: jest.fn().mockResolvedValue({ data: { session: sessionObj }, error: null }),
        signOut: jest.fn().mockResolvedValue({ error: null }),
        rpc: jest.fn().mockResolvedValue({ data: { has_password: true }, error: null }),
        mfa: {
          getAuthenticatorAssuranceLevel: jest.fn().mockResolvedValue({
            data: { currentLevel: mfaCurrent, nextLevel: mfaNext },
            error: null,
          }),
          listFactors: jest.fn().mockResolvedValue({
            data: { totp: mfaNext === 'aal2' ? [{ id: 'f1', status: 'verified', factor_type: 'totp' }] : [] },
            error: null,
          }),
        },
      };
      const dbMock = {
        from: jest.fn((tbl) => {
          if (tbl === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: jest.fn().mockResolvedValue({ data: profileRow, error: null }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: jest.fn().mockResolvedValue({ data: { registration_open: true }, error: null }),
              }),
            }),
          };
        }),
        rpc: jest.fn().mockResolvedValue({ data: { has_password: true }, error: null }),
      };
      supabaseClientModule.__setMockSupabase({
        auth: authMock,
        from: dbMock.from,
        rpc: dbMock.rpc,
      });

      sessionStorage.setItem(AuthContext.POST_AUTH_REDIRECT_KEY, target);
      sessionStorage.setItem(AuthContext.POST_AUTH_ORIGIN_KEY, '/admin-login');
      window.history.replaceState({}, '', '/?code=pkce-oauth-code');

      const view = render(
        <MemoryRouter initialEntries={['/']}>
          <AuthContext.AuthProvider>
            <AuthProbe />
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => expect(authCb).toBeTruthy());
      await act(async () => {
        await authCb('SIGNED_IN', sessionObj);
      });
      return view;
    };

    try {
      // 1) Non-staff participant stays on /admin-login (recovery UI), not /admin
      const vPart = await runOAuthCallbackCase({ role: 'participant', target: '/admin' });
      await waitFor(() => expect(screen.getByTestId('oauth-probe')).toHaveTextContent('/admin-login'));
      vPart.unmount();

      // 2) gate_staff is routed to /staff even if redirect was /staff/list
      const vGate = await runOAuthCallbackCase({ role: 'gate_staff', target: '/staff/list' });
      await waitFor(() => expect(screen.getByTestId('oauth-probe')).toHaveTextContent('/staff'));
      vGate.unmount();

      // 3) Admin preserves /staff/list
      const vAdmin = await runOAuthCallbackCase({ role: 'admin', target: '/staff/list', mfaCurrent: 'aal2', mfaNext: 'aal2' });
      await waitFor(() => expect(screen.getByTestId('oauth-probe')).toHaveTextContent('/staff/list'));
      vAdmin.unmount();

      // 4) Admin at aal1 needing MFA preserves ?redirect=/staff/list on /admin-login
      const vMfa = await runOAuthCallbackCase({ role: 'admin', target: '/staff/list', mfaCurrent: 'aal1', mfaNext: 'aal2' });
      await waitFor(() =>
        expect(screen.getByTestId('oauth-probe')).toHaveTextContent('/admin-login?redirect=%2Fstaff%2Flist'),
      );
      vMfa.unmount();
    } finally {
      window.history.replaceState({}, '', '/');
      sessionStorage.clear();
      supabaseClientModule.__setMockSupabase(null);
    }
  });
});
