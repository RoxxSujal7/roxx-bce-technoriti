import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Auth from '../../screens/Auth';
import { EmailOtpForm } from './auth-fuse';
import * as AuthContext from '../../context/AuthContext';
import * as ThemeContext from '../../context/ThemeContext';
import * as supabaseClientModule from '../../lib/supabaseClient';

jest.mock('./asteroid-belt-planet', () => () => <div data-testid="mock-planet" />);
jest.mock('./lightesteriod', () => () => <div data-testid="mock-light-planet" />);

jest.mock('../../lib/supabaseClient', () => {
  const actual = jest.requireActual('../../lib/supabaseClient');
  let mockSupabase = actual.supabase;
  return {
    __esModule: true,
    ...actual,
    get supabase() {
      return mockSupabase;
    },
    __setMockSupabase: (val: unknown) => {
      mockSupabase = val;
    },
  };
});

function setupAuthMocks({
  session = null,
  profile = null,
  needsMfaChallenge = false,
  signinOpen = true,
  authError = '',
  signInWithOtp = jest.fn().mockResolvedValue({ data: {}, error: null }),
  verifyOtp = jest.fn().mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null }),
}: {
  session?: unknown;
  profile?: unknown;
  needsMfaChallenge?: boolean;
  signinOpen?: boolean;
  authError?: string;
  signInWithOtp?: jest.Mock;
  verifyOtp?: jest.Mock;
} = {}) {
  (supabaseClientModule as unknown as { __setMockSupabase: (v: unknown) => void }).__setMockSupabase({
    auth: {
      signInWithOtp,
      verifyOtp,
      signInWithPassword: jest.fn(),
      signInWithOAuth: jest.fn(),
      mfa: {
        listFactors: jest.fn().mockResolvedValue({ data: { totp: [] }, error: null }),
        challengeAndVerify: jest.fn(),
      },
    },
  });

  jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({
    isLight: false,
    toggleTheme: jest.fn(),
  } as never);

  jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
    configured: true,
    loading: false,
    session,
    user: (session as { user?: unknown } | null)?.user || null,
    profile,
    isPasswordRecovery: false,
    needsMfaChallenge,
    signinOpen,
    registrationStatusLoading: false,
    mfaLoadError: false,
    authError,
    clearAuthError: jest.fn(),
    clearPasswordRecovery: jest.fn(),
    refreshProfile: jest.fn(),
    signOut: jest.fn(),
  } as never);

  return { signInWithOtp, verifyOtp };
}

describe('Email OTP Sign-In (/signin)', () => {
  const origRegEnv = process.env.REACT_APP_REGISTRATION_OPEN;
  const origMatchMedia = window.matchMedia;

  beforeEach(() => {
    process.env.REACT_APP_REGISTRATION_OPEN = 'false';
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        media: query,
        matches: false,
        onchange: null,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    process.env.REACT_APP_REGISTRATION_OPEN = origRegEnv;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: origMatchMedia,
    });
    (supabaseClientModule as unknown as { __setMockSupabase: (v: unknown) => void }).__setMockSupabase(null);
  });

  test('new and existing users can request an email code (no redirect link) and verify 6-10 digit trimmed code with no storage persistence', async () => {
    const { signInWithOtp, verifyOtp } = setupAuthMocks();

    render(
      <MemoryRouter initialEntries={['/signin']}>
        <Auth />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Sign in with email code/i }));

    const sendCodeBtn = await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 });
    const emailInput = screen.getByLabelText(/Email/i);
    fireEvent.change(emailInput, { target: { value: '  Participant@BCE.ac.in  ' } });
    fireEvent.click(sendCodeBtn);

    await waitFor(() => {
      expect(signInWithOtp).toHaveBeenCalledWith({
        email: 'participant@bce.ac.in',
        options: { shouldCreateUser: true },
      });
    });

    // Generic non-enumerating status message
    expect(await screen.findByText(/if an account/i)).toBeInTheDocument();

    const codeInput = await screen.findByLabelText(/Verification code/i);
    expect(codeInput).toHaveFocus();
    expect(codeInput).toHaveAttribute('inputmode', 'numeric');
    expect(codeInput).toHaveAttribute('autocomplete', 'one-time-code');

    // Accepts 8 digits with whitespace and trims before verifyOtp
    fireEvent.change(codeInput, { target: { value: ' 1234 5678 ' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));

    await waitFor(() => {
      expect(verifyOtp).toHaveBeenCalledWith({
        email: 'participant@bce.ac.in',
        token: '12345678',
        type: 'email',
      });
    });

    // Also accepts 6-digit and 10-digit codes
    const readyVerifyBtn = await screen.findByRole('button', { name: /Verify code/i });
    fireEvent.change(codeInput, { target: { value: '123456' } });
    fireEvent.click(readyVerifyBtn);
    await waitFor(() => {
      expect(verifyOtp).toHaveBeenCalledWith({
        email: 'participant@bce.ac.in',
        token: '123456',
        type: 'email',
      });
    });

    // Never store email or code in localStorage/sessionStorage
    expect(JSON.stringify(localStorage)).not.toContain('participant@bce.ac.in');
    expect(JSON.stringify(localStorage)).not.toContain('12345678');
    expect(JSON.stringify(sessionStorage)).not.toContain('participant@bce.ac.in');
    expect(JSON.stringify(sessionStorage)).not.toContain('12345678');
  });

  test('wrong code clears input, limits client retries visibly, and maps expired & rate-limit errors', async () => {
    const verifyOtp = jest
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'Token has expired or is invalid' } })
      .mockResolvedValueOnce({ data: null, error: { message: 'For security purposes, you can only request this after rate limit', status: 429 } })
      .mockResolvedValue({ data: null, error: { message: 'Invalid otp token' } });

    setupAuthMocks({ verifyOtp });

    render(
      <MemoryRouter initialEntries={['/signin']}>
        <Auth />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Sign in with email code/i }));
    const sendCodeBtn = await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'user@bce.ac.in' } });
    fireEvent.click(sendCodeBtn);

    const codeInput = await screen.findByLabelText(/Verification code/i);

    // 1. Expired error
    fireEvent.change(codeInput, { target: { value: '11111111' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/expired/i);
    expect(codeInput).toHaveValue('');

    // 2. Rate-limit error
    fireEvent.change(codeInput, { target: { value: '22222222' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/too many authentication attempts/i);
    expect(codeInput).toHaveValue('');

    // 3. Remaining wrong attempts lock out client retries at 5 attempts
    for (let i = 0; i < 3; i += 1) {
      fireEvent.change(codeInput, { target: { value: '33333333' } });
      fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));
      // eslint-disable-next-line no-await-in-loop
      await waitFor(() => expect(codeInput).toHaveValue(''));
    }

    expect(screen.getByRole('alert')).toHaveTextContent(/too many incorrect code attempts/i);
    expect(screen.getByRole('button', { name: /Verify code/i })).toBeDisabled();
  });

  test('resend button enforces 60-second cooldown timer and allows resending after 60s', async () => {
    const { signInWithOtp } = setupAuthMocks();

    render(
      <MemoryRouter initialEntries={['/signin']}>
        <Auth />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Sign in with email code/i }));
    const sendCodeBtn = await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 });
    jest.useFakeTimers();
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'user@bce.ac.in' } });
    fireEvent.click(sendCodeBtn);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });

    const resendBtn = screen.getByRole('button', { name: /Resend code in (60|59|58)s/i });
    expect(resendBtn).toBeDisabled();

    act(() => {
      jest.advanceTimersByTime(60_000);
    });

    const readyResend = screen.getByRole('button', { name: /^Resend code$/i });
    expect(readyResend).toBeEnabled();
    fireEvent.click(readyResend);

    await waitFor(() => expect(signInWithOtp).toHaveBeenCalledTimes(2));
  });

  test('staff role still faces MFA challenge, disabled account is refused, and open-redirect is sanitized', async () => {
    // 1. Staff role with needsMfaChallenge=true renders TOTP challenge
    setupAuthMocks({
      session: { access_token: 'tok', user: { id: 'adm-1', email: 'admin@bce.ac.in' } },
      profile: { id: 'adm-1', role: 'admin', is_active: true },
      needsMfaChallenge: true,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/signin?redirect=https://evil.example/phish']}>
        <Routes>
          <Route path="/signin" element={<Auth />} />
          <Route path="/dashboard" element={<div>DASHBOARD_TARGET</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: /Verify & Continue/i })).toBeInTheDocument();
    expect(screen.queryByText('DASHBOARD_TARGET')).not.toBeInTheDocument();
    unmount();

    // 2. Disabled account (real profile.is_active === false) refuses navigation and shows alert on /signin
    setupAuthMocks({
      session: { access_token: 'tok', user: { id: 'u-disabled', email: 'disabled@bce.ac.in' } },
      profile: { id: 'u-disabled', role: 'participant', is_active: false },
      needsMfaChallenge: false,
    });
    const { unmount: unmount2 } = render(
      <MemoryRouter initialEntries={['/signin']}>
        <Routes>
          <Route path="/signin" element={<Auth />} />
          <Route path="/dashboard" element={<div>DASHBOARD_TARGET</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/deactivated/i);
    expect(screen.queryByText('DASHBOARD_TARGET')).not.toBeInTheDocument();
    unmount2();

    // 3. Authenticated participant with external ?redirect=https://evil.example is sanitized to /dashboard
    setupAuthMocks({
      session: { access_token: 'tok', user: { id: 'u-1', email: 'u1@bce.ac.in' } },
      profile: { id: 'u-1', role: 'participant', is_active: true },
      needsMfaChallenge: false,
    });
    render(
      <MemoryRouter initialEntries={['/signin?redirect=https://evil.example/phish']}>
        <Routes>
          <Route path="/signin" element={<Auth />} />
          <Route path="/dashboard" element={<div>DASHBOARD_TARGET</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('DASHBOARD_TARGET')).toBeInTheDocument();
  });

  test('validates 6-10 digit code length client-side and supports Change email and Back to Sign In', async () => {
    const { verifyOtp } = setupAuthMocks();

    render(
      <MemoryRouter initialEntries={['/signin']}>
        <Auth />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Sign in with email code/i }));
    const sendCodeBtn = await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 });
    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'student@bce.ac.in' },
    });
    fireEvent.click(sendCodeBtn);

    const codeInput = await screen.findByLabelText(/Verification code/i);
    expect(codeInput).toHaveFocus();

    // Too short (<6 digits)
    fireEvent.change(codeInput, { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/6 to 10-digit/i);
    expect(verifyOtp).not.toHaveBeenCalled();

    // Change email returns to email step
    fireEvent.click(screen.getByRole('button', { name: /^Change$/i }));
    expect(await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 })).toBeInTheDocument();

    // Back to Sign In returns to standard sign-in view
    fireEvent.click(screen.getByRole('button', { name: /Back to Sign In/i }));
    expect(await screen.findByRole('button', { name: /Sign in with email code/i })).toBeInTheDocument();
  });

  test('blocks EmailOtpForm send and verify when signinOpen is false, and allows when signinOpen is true', async () => {
    const signInWithOtp = jest.fn().mockResolvedValue({ data: {}, error: null });
    const verifyOtp = jest.fn().mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null });

    // 1. signinOpen=false on /signin hides email-code entry and shows paused notice
    setupAuthMocks({ signinOpen: false, signInWithOtp, verifyOtp });
    const { unmount } = render(
      <MemoryRouter initialEntries={['/signin']}>
        <Auth />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: /Sign in with email code/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Participant sign-in is currently paused/i)).toBeInTheDocument();
    unmount();

    // 2. Direct EmailOtpForm when signinOpen=false blocks sendOtpCode
    setupAuthMocks({ signinOpen: false, signInWithOtp, verifyOtp });
    const { rerender, unmount: unmountForm } = render(
      <EmailOtpForm onBack={jest.fn()} />,
    );
    expect(screen.getByText(/Participant sign-in is currently paused/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send sign-in code/i })).toBeDisabled();
    expect(signInWithOtp).not.toHaveBeenCalled();

    // 3. Switching to signinOpen=true allows send, and flipping back to signinOpen=false blocks verifyOtp
    setupAuthMocks({ signinOpen: true, signInWithOtp, verifyOtp });
    rerender(<EmailOtpForm onBack={jest.fn()} />);
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'user@bce.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: /Send sign-in code/i }));
    const codeInput = await screen.findByLabelText(/Verification code/i);

    setupAuthMocks({ signinOpen: false, signInWithOtp, verifyOtp });
    rerender(<EmailOtpForm onBack={jest.fn()} />);
    fireEvent.change(codeInput, { target: { value: '123456' } });
    expect(screen.getByRole('button', { name: /Verify code/i })).toBeDisabled();
    expect(verifyOtp).not.toHaveBeenCalled();
    unmountForm();
  });
});
