import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Auth from '../../screens/Auth';
import { AuthUI, EmailOtpForm } from './auth-fuse';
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
    get isSupabaseConfigured() {
      return Boolean(mockSupabase);
    },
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
  pendingOtpPasswordSetup = false,
  signinOpen = true,
  signupOpen = true,
  hasPassword = false,
  authError = '',
  signInWithOtp = jest.fn().mockResolvedValue({ data: {}, error: null }),
  verifyOtp = jest.fn().mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null }),
  signUp = jest.fn().mockResolvedValue({ data: { user: { id: 'u-new', identities: [{ id: 'id-1' }] }, session: null }, error: null }),
  updateUser = jest.fn().mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null }),
  signInWithOAuth = jest.fn(),
}: {
  session?: unknown;
  profile?: unknown;
  needsMfaChallenge?: boolean;
  pendingOtpPasswordSetup?: boolean;
  signinOpen?: boolean;
  signupOpen?: boolean;
  hasPassword?: boolean;
  authError?: string;
  signInWithOtp?: jest.Mock;
  verifyOtp?: jest.Mock;
  signUp?: jest.Mock;
  updateUser?: jest.Mock;
  signInWithOAuth?: jest.Mock;
} = {}) {
  const rpc = jest.fn().mockResolvedValue({ data: { has_password: hasPassword }, error: null });
  const beginOtpPasswordSetup = jest.fn();
  const completeOtpPasswordSetup = jest.fn();
  const refreshPasswordStatus = jest.fn().mockResolvedValue(true);

  (supabaseClientModule as unknown as { __setMockSupabase: (v: unknown) => void }).__setMockSupabase({
    rpc,
    auth: {
      signInWithOtp,
      verifyOtp,
      signUp,
      updateUser,
      signInWithPassword: jest.fn(),
      signInWithOAuth,
      mfa: {
        getAuthenticatorAssuranceLevel: jest.fn().mockResolvedValue({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }),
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
    hasPassword,
    pendingOtpPasswordSetup,
    needsMfaChallenge,
    signinOpen,
    signupOpen,
    registrationStatusLoading: false,
    mfaLoadError: false,
    authError,
    clearAuthError: jest.fn(),
    clearPasswordRecovery: jest.fn(),
    beginOtpPasswordSetup,
    completeOtpPasswordSetup,
    refreshPasswordStatus,
    refreshProfile: jest.fn(),
    signOut: jest.fn(),
  } as never);

  return {
    signInWithOtp,
    verifyOtp,
    signUp,
    updateUser,
    rpc,
    beginOtpPasswordSetup,
    completeOtpPasswordSetup,
    refreshPasswordStatus,
  };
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

  test('/signin omits the Sign in with email code button below Continue with Google', () => {
    setupAuthMocks();

    render(
      <MemoryRouter initialEntries={['/signin']}>
        <Auth />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sign in with email code/i })).not.toBeInTheDocument();
  });

  test('new and passwordless users verify OTP, create a strong password via updateUser, and existing password users skip straight in', async () => {
    const onSuccess = jest.fn();
    const { signInWithOtp, verifyOtp, updateUser, beginOtpPasswordSetup, completeOtpPasswordSetup, refreshPasswordStatus } = setupAuthMocks({ hasPassword: false });

    const { unmount } = render(<EmailOtpForm onBack={jest.fn()} onSuccess={onSuccess} />);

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

    const codeInput = await screen.findByLabelText(/Verification code/i, {}, { timeout: 3000 });
    expect(codeInput).toHaveFocus();
    expect(codeInput).toHaveAttribute('inputmode', 'numeric');
    expect(codeInput).toHaveAttribute('autocomplete', 'one-time-code');

    // Accepts 8 digits with whitespace and trims before verifyOtp
    fireEvent.change(codeInput, { target: { value: ' 1234 5678 ' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));

    await waitFor(() => {
      expect(beginOtpPasswordSetup).toHaveBeenCalledTimes(1);
      expect(verifyOtp).toHaveBeenCalledWith({
        email: 'participant@bce.ac.in',
        token: '12345678',
        type: 'email',
      });
    });

    // Transitions to post-OTP password creation step when user has no password yet
    expect(await screen.findByRole('heading', { name: /Create your password/i })).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();

    // Enforces strong password + matching confirmation
    const createPwInput = await screen.findByLabelText(/^Create Password$/i);
    fireEvent.change(createPwInput, { target: { value: 'short' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Password & Continue/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 12 characters/i);
    expect(updateUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Create Password$/i), { target: { value: 'StrongPass123!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Password & Continue/i }));

    await waitFor(() => {
      expect(updateUser).toHaveBeenCalledWith({ password: 'StrongPass123!' });
      expect(refreshPasswordStatus).toHaveBeenCalledTimes(1);
      expect(completeOtpPasswordSetup).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    // Never store email or code in localStorage/sessionStorage
    expect(JSON.stringify(localStorage)).not.toContain('participant@bce.ac.in');
    expect(JSON.stringify(localStorage)).not.toContain('12345678');
    expect(JSON.stringify(sessionStorage)).not.toContain('participant@bce.ac.in');
    expect(JSON.stringify(sessionStorage)).not.toContain('12345678');
    unmount();

    // Existing user who already has a password skips password creation after 6-digit OTP verification
    const onSuccessExisting = jest.fn();
    const existingMocks = setupAuthMocks({ hasPassword: true });
    render(<EmailOtpForm onBack={jest.fn()} onSuccess={onSuccessExisting} />);
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'existing@bce.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: /Send sign-in code/i }));
    const codeInput2 = await screen.findByLabelText(/Verification code/i);
    fireEvent.change(codeInput2, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));

    await waitFor(() => {
      expect(existingMocks.verifyOtp).toHaveBeenCalledWith({
        email: 'existing@bce.ac.in',
        token: '123456',
        type: 'email',
      });
      expect(existingMocks.completeOtpPasswordSetup).toHaveBeenCalled();
      expect(onSuccessExisting).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('heading', { name: /Create your password/i })).not.toBeInTheDocument();
  });

  test('SignInForm password step links to EmailOtpForm and SignUpForm handles existing identities + 8-digit OTP cleanly', async () => {
    const signUpObfuscated = jest.fn().mockResolvedValue({
      data: { user: { id: 'existing-id', identities: [] }, session: null },
      error: null,
    });
    const { signInWithOtp } = setupAuthMocks({ signUp: signUpObfuscated, hasPassword: false });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/signin']}>
        <AuthUI initialIsSignIn />
      </MemoryRouter>,
    );

    // 1. From SignIn password step, user can switch to EmailOtpForm with email prefilled
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'aashutech04@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    const useOtpBtn = await screen.findByRole('button', { name: /Use email code instead/i });
    fireEvent.click(useOtpBtn);
    const otpEmailInput = await screen.findByLabelText(/^Email$/i);
    expect(otpEmailInput).toHaveValue('aashutech04@gmail.com');
    fireEvent.click(screen.getByRole('button', { name: /Send sign-in code/i }));
    await waitFor(() => {
      expect(signInWithOtp).toHaveBeenCalledWith({
        email: 'aashutech04@gmail.com',
        options: { shouldCreateUser: true },
      });
    });
    unmount();

    // 2. On SignUp, an obfuscated existing user (identities: []) shows actionable error instead of fake OTP prompt
    setupAuthMocks({ signUp: signUpObfuscated, hasPassword: false });
    const { unmount: unmountSignup } = render(
      <MemoryRouter initialEntries={['/signup']}>
        <AuthUI initialIsSignIn={false} />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'aashutech04@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    fireEvent.change(await screen.findByLabelText(/Full Name/i), { target: { value: 'Aashu Mishra' } });
    fireEvent.change(screen.getByPlaceholderText('Minimum 12 characters'), { target: { value: 'StrongPass123!' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter your password'), { target: { value: 'StrongPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign Up/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already exist/i);
    expect(screen.queryByLabelText(/Verification code/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sign in \/ Set password with email code/i }));
    expect(await screen.findByRole('button', { name: /Send sign-in code/i })).toBeInTheDocument();
    unmountSignup();

    // 3. On SignUp, 8-digit OTP verification works cleanly
    const signUpNew = jest.fn().mockResolvedValue({
      data: { user: { id: 'new-id', identities: [{ id: 'ident-1' }] }, session: null },
      error: null,
    });
    const verifySignupOtp = jest.fn().mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null });
    setupAuthMocks({ signUp: signUpNew, verifyOtp: verifySignupOtp });
    render(
      <MemoryRouter initialEntries={['/signup']}>
        <AuthUI initialIsSignIn={false} />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'fresh@bce.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    fireEvent.change(await screen.findByLabelText(/Full Name/i), { target: { value: 'Fresh User' } });
    fireEvent.change(screen.getByPlaceholderText('Minimum 12 characters'), { target: { value: 'StrongPass123!' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter your password'), { target: { value: 'StrongPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign Up/i }));

    const signupOtpInput = await screen.findByLabelText(/Verification code/i);
    fireEvent.change(signupOtpInput, { target: { value: ' 12345678 ' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));
    await waitFor(() => {
      expect(verifySignupOtp).toHaveBeenCalledWith({
        email: 'fresh@bce.ac.in',
        token: '12345678',
        type: 'signup',
      });
    });
  }, 15000);

  test('wrong code clears input, limits client retries visibly, and maps expired & rate-limit errors', async () => {
    const verifyOtp = jest
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'Token has expired or is invalid' } })
      .mockResolvedValueOnce({ data: null, error: { message: 'For security purposes, you can only request this after rate limit', status: 429 } })
      .mockResolvedValue({ data: null, error: { message: 'Invalid otp token' } });

    setupAuthMocks({ verifyOtp });

    render(<EmailOtpForm onBack={jest.fn()} />);

    const sendCodeBtn = await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'user@bce.ac.in' } });
    fireEvent.click(sendCodeBtn);

    const codeInput = await screen.findByLabelText(/Verification code/i, {}, { timeout: 3000 });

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

    render(<EmailOtpForm onBack={jest.fn()} />);

    const sendCodeBtn = await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 });
    jest.useFakeTimers();
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'user@bce.ac.in' } });
    fireEvent.click(sendCodeBtn);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    for (let i = 0; i < 20 && !screen.queryByRole('button', { name: /Resend code in/i }); i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await act(async () => {
        jest.advanceTimersByTime(50);
        await Promise.resolve();
      });
    }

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
    const onBack = jest.fn();

    render(<EmailOtpForm onBack={onBack} />);

    const sendCodeBtn = await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 });
    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: 'student@bce.ac.in' },
    });
    fireEvent.click(sendCodeBtn);

    const codeInput = await screen.findByLabelText(/Verification code/i, {}, { timeout: 3000 });
    expect(codeInput).toHaveFocus();

    // Too short (<6 digits)
    fireEvent.change(codeInput, { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/6 to 10-digit/i);
    expect(verifyOtp).not.toHaveBeenCalled();

    // Change email returns to email step
    fireEvent.click(screen.getByRole('button', { name: /^Change$/i }));
    expect(await screen.findByRole('button', { name: /Send sign-in code/i }, { timeout: 3000 })).toBeInTheDocument();

    // Back to Sign In invokes onBack
    fireEvent.click(screen.getByRole('button', { name: /Back to Sign In/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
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
    const codeInput = await screen.findByLabelText(/Verification code/i, {}, { timeout: 3000 });

    setupAuthMocks({ signinOpen: false, signInWithOtp, verifyOtp });
    rerender(<EmailOtpForm onBack={jest.fn()} />);
    fireEvent.change(codeInput, { target: { value: '123456' } });
    expect(screen.getByRole('button', { name: /Verify code/i })).toBeDisabled();
    expect(verifyOtp).not.toHaveBeenCalled();
    unmountForm();
  });

  test('EmailOtpForm Skip for now completes login and Auth holds redirect while pendingOtpPasswordSetup is true', async () => {
    const onSuccess = jest.fn();
    const { completeOtpPasswordSetup } = setupAuthMocks({ hasPassword: false });

    const { unmount } = render(<EmailOtpForm onBack={jest.fn()} onSuccess={onSuccess} />);
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'skip@bce.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: /Send sign-in code/i }));
    const codeInput = await screen.findByLabelText(/Verification code/i, {}, { timeout: 3000 });
    fireEvent.change(codeInput, { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify code/i }));

    expect(await screen.findByRole('heading', { name: /Create your password/i })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/i }));
    expect(completeOtpPasswordSetup).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    unmount();

    // Auth route holds redirect while pendingOtpPasswordSetup is true, then navigates when false
    setupAuthMocks({
      session: { access_token: 'tok', user: { id: 'u-otp', email: 'otp@bce.ac.in' } },
      profile: { id: 'u-otp', role: 'participant', is_active: true },
      pendingOtpPasswordSetup: true,
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={['/signin']}>
        <Routes>
          <Route path="/signin" element={<Auth />} />
          <Route path="/dashboard" element={<div>DASHBOARD_TARGET</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText('DASHBOARD_TARGET')).not.toBeInTheDocument();

    setupAuthMocks({
      session: { access_token: 'tok', user: { id: 'u-otp', email: 'otp@bce.ac.in' } },
      profile: { id: 'u-otp', role: 'participant', is_active: true },
      pendingOtpPasswordSetup: false,
    });
    rerender(
      <MemoryRouter initialEntries={['/signin']}>
        <Routes>
          <Route path="/signin" element={<Auth />} />
          <Route path="/dashboard" element={<div>DASHBOARD_TARGET</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('DASHBOARD_TARGET')).toBeInTheDocument();
  });

  test('Google OAuth resets redirecting state on bfcache pageshow, visibilitychange, and 15s timeout while preventing double clicks', async () => {
    const signInWithOAuth = jest.fn().mockResolvedValue({ data: { url: 'https://accounts.google.com/o/oauth2' }, error: null });
    setupAuthMocks({ signInWithOAuth });

    // 1. bfcache pageshow(persisted: true) resets Google button & cleans sessionStorage
    const { unmount } = render(
      <MemoryRouter initialEntries={['/signin?redirect=/register']}>
        <Auth />
      </MemoryRouter>,
    );

    const googleBtn = screen.getByRole('button', { name: /Continue with Google/i });
    fireEvent.click(googleBtn);
    fireEvent.click(googleBtn);

    expect(signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_REDIRECT_KEY)).toBe('/register');
    expect(screen.getByRole('button', { name: /Redirecting to Google/i })).toBeDisabled();

    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalled());

    act(() => {
      const ev = new Event('pageshow') as Event & { persisted?: boolean };
      ev.persisted = true;
      window.dispatchEvent(ev);
    });

    const resetBtn = await screen.findByRole('button', { name: /Continue with Google/i });
    expect(resetBtn).toBeEnabled();
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_REDIRECT_KEY)).toBeNull();
    unmount();

    // 2. visibilitychange does NOT clear while OAuth request is still in-flight, then clears once settled & no session
    let resolveOAuth!: (val: unknown) => void;
    const pendingOAuth = jest.fn(
      () => new Promise((resolve) => {
        resolveOAuth = resolve;
      }),
    );
    setupAuthMocks({ signInWithOAuth: pendingOAuth });
    const { unmount: unmountVis } = render(
      <MemoryRouter initialEntries={['/signup']}>
        <Auth />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    expect(screen.getByRole('button', { name: /Redirecting to Google/i })).toBeDisabled();

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByRole('button', { name: /Redirecting to Google/i })).toBeDisabled();

    await act(async () => {
      resolveOAuth({ data: { url: 'https://accounts.google.com/o/oauth2' }, error: null });
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByRole('button', { name: /Continue with Google/i })).toBeEnabled();
    unmountVis();

    // 3. 15s safety timeout resets button with friendly message
    jest.useFakeTimers();
    const settledOAuth = jest.fn().mockResolvedValue({ data: { url: 'https://accounts.google.com/o/oauth2' }, error: null });
    setupAuthMocks({ signInWithOAuth: settledOAuth });
    const { unmount: unmountTimeout } = render(
      <MemoryRouter initialEntries={['/signin']}>
        <Auth />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole('button', { name: /Redirecting to Google/i })).toBeDisabled();

    act(() => {
      jest.advanceTimersByTime(15_000);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/timed out/i);
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeEnabled();
    unmountTimeout();

    // 4. pagehide resets button immediately while keeping redirect storage; focus also recovers after settle
    jest.useRealTimers();
    setupAuthMocks({ signInWithOAuth: settledOAuth });
    const { unmount: unmountPageHide } = render(
      <MemoryRouter initialEntries={['/signin?redirect=/dashboard']}>
        <Auth />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    expect(screen.getByRole('button', { name: /Redirecting to Google/i })).toBeDisabled();
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(await screen.findByRole('button', { name: /Continue with Google/i })).toBeEnabled();
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_REDIRECT_KEY)).toBe('/dashboard');

    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(await screen.findByRole('button', { name: /Continue with Google/i })).toBeEnabled();
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_REDIRECT_KEY)).toBeNull();
    unmountPageHide();
  });

  test('OAuth error query params show friendly message, clean URL via replaceState, and keep Google button enabled', async () => {
    jest.restoreAllMocks();
    const origUrl = window.location.pathname + window.location.search + window.location.hash;
    try {
      sessionStorage.setItem(AuthContext.POST_AUTH_ORIGIN_KEY, '/signin');
      window.history.replaceState({}, '', '/signin?error=access_denied&error_description=RAW_PROVIDER_DETAIL_XYZ');
      (supabaseClientModule as unknown as { __setMockSupabase: (v: unknown) => void }).__setMockSupabase({
        rpc: jest.fn().mockResolvedValue({ data: null, error: null }),
        auth: {
          onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
          signInWithOAuth: jest.fn(),
        },
        from: jest.fn(),
      });

      const { unmount } = render(
        <MemoryRouter initialEntries={['/signin?error=access_denied&error_description=RAW_PROVIDER_DETAIL_XYZ']}>
          <AuthContext.AuthProvider>
            <Routes>
              <Route path="/signin" element={<Auth />} />
              <Route path="/" element={<Auth />} />
            </Routes>
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(/Sign-in was cancelled\. Please try again\./i);
      expect(screen.queryByText(/RAW_PROVIDER_DETAIL_XYZ/i)).not.toBeInTheDocument();
      await waitFor(() => expect(window.location.search).toBe(''));
      expect(await screen.findByRole('button', { name: /Continue with Google/i })).toBeEnabled();
      unmount();
    } finally {
      window.history.replaceState({}, '', origUrl);
    }
  });
});
