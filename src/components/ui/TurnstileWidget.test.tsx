import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TurnstileWidget from './TurnstileWidget';
import { EmailOtpForm } from './auth-fuse';
import * as AuthContext from '../../context/AuthContext';
import * as ThemeContext from '../../context/ThemeContext';
import * as supabaseClientModule from '../../lib/supabaseClient';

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
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    delete window.turnstile;
    if (origSiteKey === undefined) delete process.env.REACT_APP_TURNSTILE_SITE_KEY;
    else process.env.REACT_APP_TURNSTILE_SITE_KEY = origSiteKey;
  });

  test('renders interaction-only, auto-resets once on stall, and offers Refresh check', async () => {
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
    render(<TurnstileWidget action="signup" onStatusChange={(s) => statuses.push(s)} />);

    await waitFor(() => {
      expect(capturedOpts.appearance).toBe('interaction-only');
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
    expect(screen.getByRole('button', { name: /Refresh check/i })).toBeInTheDocument();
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
});
