import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import StaffAttendance from '../screens/StaffAttendance';
import StaffList from '../screens/StaffList';
import VerifyPass from '../screens/VerifyPass';
import AdminLogin from '../screens/AdminLogin';
import * as AuthContext from '../context/AuthContext';
import * as ThemeContext from '../context/ThemeContext';
import * as supabaseClientModule from '../lib/supabaseClient';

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
});
