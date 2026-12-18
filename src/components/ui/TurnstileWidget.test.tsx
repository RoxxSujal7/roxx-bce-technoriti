import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TurnstileWidget from './TurnstileWidget';
import { AuthUI, EmailOtpForm } from './auth-fuse';
import * as AuthContext from '../../context/AuthContext';
import * as ThemeContext from '../../context/ThemeContext';
import * as supabaseClientModule from '../../lib/supabaseClient';
import { MemoryRouter } from 'react-router-dom';

jest.mock('./asteroid-belt-planet', () => () => null);
jest.mock('./lightesteriod', () => () => null);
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

describe('TurnstileWidget smart verification & recovery', () => {
  const origSiteKey = process.env.REACT_APP_TURNSTILE_SITE_KEY;

  beforeEach(() => {
    process.env.REACT_APP_TURNSTILE_SITE_KEY = '0x4AAAAAAATestKey';
    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({ isLight: true } as ReturnType<typeof ThemeContext.useTheme>);
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    delete window.turnstile;
    if (origSiteKey === undefined) delete process.env.REACT_APP_TURNSTILE_SITE_KEY;
    else process.env.REACT_APP_TURNSTILE_SITE_KEY = origSiteKey;
  });

  test('renders visible always mode, auto-resets once on stall, and offers Refresh check', async () => {
    jest.useFakeTimers();
    let capturedOpts: Record<string, any> = {};
    const resetFn = jest.fn();
    const removeFn = jest.fn();

    window.turnstile = {
      ready: (cb) => cb(),
      render: (_el, opts) => {
        capturedOpts = opts;
        return 'widget-1';
      },
      reset: resetFn,
      remove: removeFn,
    };

    const statuses: string[] = [];
    const onRetry = jest.fn();
    render(<TurnstileWidget action="signup" onStatusChange={(s) => statuses.push(s)} onRetry={onRetry} />);

    await waitFor(() => {
      expect(capturedOpts.appearance).toBe('always');
    });
    expect(capturedOpts['refresh-expired']).toBe('auto');
    expect(capturedOpts['refresh-timeout']).toBe('auto');
    expect(statuses).toContain('verifying');

    // Silent auto-reset triggers at 6s when still verifying
    act(() => {
      jest.advanceTimersByTime(6100);
    });
    expect(resetFn).toHaveBeenCalledWith('widget-1');

    // Stall banner appears at 13s if Cloudflare still hasn't returned a token
    act(() => {
      jest.advanceTimersByTime(7200);
    });
    expect(await screen.findByText(/taking longer than usual/i)).toBeInTheDocument();
    const refreshBtn = screen.getByRole('button', { name: /Refresh check/i });
    expect(refreshBtn).toBeInTheDocument();

    fireEvent.click(refreshBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Loading security check/i)).toBeInTheDocument();
  });

  test('pauses stall reset when interactive challenge is shown and resumes when resolved', async () => {
    jest.useFakeTimers();
    let capturedOpts: Record<string, any> = {};
    const resetFn = jest.fn();

    window.turnstile = {
      ready: (cb) => cb(),
      render: (_el, opts) => {
        capturedOpts = opts;
        return 'widget-2';
      },
      reset: resetFn,
      remove: jest.fn(),
    };

    const onToken = jest.fn();
    render(<TurnstileWidget action="signup" onToken={onToken} />);

    await waitFor(() => {
      expect(typeof capturedOpts['before-interactive-callback']).toBe('function');
    });

    act(() => {
      capturedOpts['before-interactive-callback']();
      jest.advanceTimersByTime(15000);
    });

    expect(resetFn).not.toHaveBeenCalled();
    expect(screen.queryByText(/taking longer than usual/i)).not.toBeInTheDocument();

    act(() => {
      capturedOpts.callback('tok-interactive-123');
    });
    expect(onToken).toHaveBeenCalledWith('tok-interactive-123');
  });

  test('auto-submits queued form as soon as active Turnstile verification completes', async () => {
    let capturedOpts: Record<string, any> = {};
    window.turnstile = {
      ready: (cb) => cb(),
      render: (_el, opts) => {
        capturedOpts = opts;
        return 'widget-3';
      },
      reset: jest.fn(),
      remove: jest.fn(),
    };

    const signInWithOtp = jest.fn().mockResolvedValue({ data: {}, error: null });
    (supabaseClientModule as any).__setMockSupabase({
      auth: {
        signInWithOtp,
        verifyOtp: jest.fn(),
        updateUser: jest.fn(),
        signOut: jest.fn(),
      },
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      signinOpen: true,
      signupOpen: true,
      registrationStatusLoading: false,
      beginOtpPasswordSetup: jest.fn(),
      completeOtpPasswordSetup: jest.fn(),
      refreshPasswordStatus: jest.fn(),
    } as any);

    render(<EmailOtpForm onBack={jest.fn()} />);

    await waitFor(() => {
      expect(typeof capturedOpts.callback).toBe('function');
    });

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'student@bce.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: /Send sign-in code/i }));

    expect(screen.getByRole('button', { name: /Verifying security/i })).toBeDisabled();
    expect(signInWithOtp).not.toHaveBeenCalled();

    act(() => {
      capturedOpts.callback('fresh-turnstile-token');
    });

    await waitFor(() => {
      expect(signInWithOtp).toHaveBeenCalledWith({
        email: 'student@bce.ac.in',
        options: {
          shouldCreateUser: true,
          captchaToken: 'fresh-turnstile-token',
        },
      });
    });
  });

  const installInstantTurnstileMock = () => {
    const resetFn = jest.fn();
    const removeFn = jest.fn();
    let seq = 0;
    let renderCalls = 0;
    let latestOpts: Record<string, any> | null = null;
    window.turnstile = {
      ready: (cb) => cb(),
      render: (_el, opts) => {
        renderCalls += 1;
        latestOpts = opts;
        const tok = `fresh-token-${++seq}`;
        window.setTimeout(() => (opts as { callback?: (token: string) => void }).callback?.(tok), 0);
        return `widget-${seq}`;
      },
      reset: () => {
        resetFn();
        const tok = `fresh-token-${++seq}`;
        window.setTimeout(() => (latestOpts as { callback?: (token: string) => void } | null)?.callback?.(tok), 0);
      },
      remove: removeFn,
    };
    return { resetFn, removeFn, getRenderCalls: () => renderCalls };
  };

  test('SignInForm skips password field and prompts Continue with Google for Google-only accounts', async () => {
    const { removeFn, getRenderCalls } = installInstantTurnstileMock();
    const signInWithOAuth = jest.fn().mockResolvedValue({ error: null });
    (supabaseClientModule as any).__setMockSupabase({
      auth: {
        signInWithOAuth,
        signInWithPassword: jest.fn(),
        signInWithOtp: jest.fn(),
      },
    });
    jest.spyOn(supabaseClientModule, 'canCheckAuthSignInMode').mockReturnValue(true);
    const fetchAuthSpy = jest.spyOn(supabaseClientModule, 'fetchAuthSignInMode').mockResolvedValue({
      exists: true,
      mode: 'google_only',
      hasGoogle: true,
      hasPassword: false,
      checked: true,
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      signinOpen: true,
      signupOpen: true,
      registrationStatusLoading: false,
      registrationOpen: true,
      clearAuthError: jest.fn(),
    } as any);

    render(
      <MemoryRouter initialEntries={['/signin']}>
        <AuthUI initialIsSignIn />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getRenderCalls()).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'aashutoshk625@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    expect(await screen.findByText(/created with Google and does not have a password/i)).toBeInTheDocument();
    expect(fetchAuthSpy).toHaveBeenCalledWith('aashutoshk625@gmail.com', 'fresh-token-1');
    await waitFor(() => {
      expect(removeFn).toHaveBeenCalled();
    });
    expect(screen.queryByPlaceholderText('Password')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    await waitFor(() => {
      expect(signInWithOAuth).toHaveBeenCalledWith({
        provider: 'google',
        options: { redirectTo: expect.any(String) },
      });
    });
  });

  test('SignUpForm catches existing Google-only email before showing profile/password fields', async () => {
    const { removeFn, getRenderCalls } = installInstantTurnstileMock();
    const signInWithOAuth = jest.fn().mockResolvedValue({ error: null });
    (supabaseClientModule as any).__setMockSupabase({
      auth: {
        signInWithOAuth,
        signUp: jest.fn(),
        signInWithOtp: jest.fn(),
      },
    });
    jest.spyOn(supabaseClientModule, 'canCheckAuthSignInMode').mockReturnValue(true);
    const fetchAuthSpy = jest.spyOn(supabaseClientModule, 'fetchAuthSignInMode').mockResolvedValue({
      exists: true,
      mode: 'google_only',
      hasGoogle: true,
      hasPassword: false,
      checked: true,
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      signinOpen: true,
      signupOpen: true,
      registrationStatusLoading: false,
      registrationOpen: true,
      clearAuthError: jest.fn(),
    } as any);

    render(
      <MemoryRouter initialEntries={['/signup']}>
        <AuthUI initialIsSignIn={false} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getRenderCalls()).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'technoritibce27@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    expect(await screen.findByText(/Already registered with Google/i)).toBeInTheDocument();
    expect(fetchAuthSpy).toHaveBeenCalledWith('technoritibce27@gmail.com', 'fresh-token-1');
    await waitFor(() => {
      expect(removeFn).toHaveBeenCalled();
    });
    expect(screen.queryByLabelText(/Full Name/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Minimum 12 characters')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    await waitFor(() => {
      expect(signInWithOAuth).toHaveBeenCalledWith({
        provider: 'google',
        options: { redirectTo: expect.any(String) },
      });
    });
  });

  test('SignUpForm catches existing password account and hands off to SignIn password step', async () => {
    const { getRenderCalls } = installInstantTurnstileMock();
    (supabaseClientModule as any).__setMockSupabase({
      auth: {
        signInWithOAuth: jest.fn(),
        signUp: jest.fn(),
        signInWithPassword: jest.fn(),
      },
    });
    jest.spyOn(supabaseClientModule, 'canCheckAuthSignInMode').mockReturnValue(true);
    jest.spyOn(supabaseClientModule, 'fetchAuthSignInMode').mockResolvedValue({
      exists: true,
      mode: 'password',
      hasGoogle: false,
      hasPassword: true,
      checked: true,
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      signinOpen: true,
      signupOpen: true,
      registrationStatusLoading: false,
      registrationOpen: true,
      clearAuthError: jest.fn(),
    } as any);

    render(
      <MemoryRouter initialEntries={['/signup']}>
        <AuthUI initialIsSignIn={false} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getRenderCalls()).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'existing@bce.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    expect(await screen.findByText(/Account already registered/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Full Name/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sign in with password/i }));
    expect(await screen.findByPlaceholderText('Password')).toBeInTheDocument();
    expect(screen.getByText('existing@bce.ac.in')).toBeInTheDocument();
  });

  test('SignInForm sends Turnstile token to provider-check and surfaces captcha failures cleanly', async () => {
    const { resetFn, getRenderCalls } = installInstantTurnstileMock();
    const fetchAuthSpy = jest.spyOn(supabaseClientModule, 'fetchAuthSignInMode').mockResolvedValue({
      exists: null,
      mode: 'password',
      hasGoogle: false,
      hasPassword: false,
      checked: false,
      captchaError: 'Security check failed. Please complete the verification and try again.',
    } as any);
    jest.spyOn(supabaseClientModule, 'canCheckAuthSignInMode').mockReturnValue(true);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      signinOpen: true,
      signupOpen: true,
      registrationStatusLoading: false,
      registrationOpen: true,
      clearAuthError: jest.fn(),
    } as any);

    render(
      <MemoryRouter initialEntries={['/signin']}>
        <AuthUI initialIsSignIn />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getRenderCalls()).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'student@bce.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    expect(await screen.findByText(/Security check failed/i)).toBeInTheDocument();
    expect(fetchAuthSpy).toHaveBeenCalledWith('student@bce.ac.in', 'fresh-token-1');
    await waitFor(() => {
      expect(resetFn).toHaveBeenCalled();
    });
    expect(screen.queryByPlaceholderText('Password')).not.toBeInTheDocument();
  });
});
