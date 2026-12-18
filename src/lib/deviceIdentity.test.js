import {
  __resetDeviceIdentityForTests,
  ensureDeviceHeaders,
  getAuthRateCooldownSeconds,
  getPersistentDeviceId,
  invalidateCachedDeviceToken,
  parseRetryAfterSeconds,
  setAuthRateCooldown,
} from './deviceIdentity';
import { resolveGuardedAuthGateUrl } from './supabaseClient';

describe('deviceIdentity and auth-email-gate routing', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    __resetDeviceIdentityForTests();
  });

  test('persists a stable device_id and caches signed device_token from device-init', async () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        device_id: 'dev-1234567890abcdef',
        device_token: 'v1.dev-1234567890abcdef.9999999999.abcdef123456.deadbeef',
        expires_at: futureExp,
      }),
    });

    const id1 = await getPersistentDeviceId();
    const id2 = await getPersistentDeviceId();
    expect(id1).toBe(id2);
    expect(id1.length).toBeGreaterThanOrEqual(16);

    const h1 = await ensureDeviceHeaders({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-123',
      fetchImpl: fetchMock,
    });
    expect(h1['X-Device-Id']).toBe('dev-1234567890abcdef');
    expect(h1['X-Device-Token']).toMatch(/^v1\./);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Second call uses cached token without hitting device-init again
    const h2 = await ensureDeviceHeaders({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-123',
      fetchImpl: fetchMock,
    });
    expect(h2['X-Device-Token']).toBe(h1['X-Device-Token']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('falls back gracefully when device-init fails without throwing', async () => {
    const fetchMock = jest.fn().mockRejectedValue(new Error('network error'));
    const headers = await ensureDeviceHeaders({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-123',
      fetchImpl: fetchMock,
    });
    expect(headers['X-Device-Id']).toBeTruthy();
    expect(headers['X-Device-Token']).toBeUndefined();
  });

  test('resolveGuardedAuthGateUrl routes only email-sending auth endpoints through auth-email-gate', () => {
    const base = 'https://proj.supabase.co';
    expect(resolveGuardedAuthGateUrl(`${base}/auth/v1/otp?redirect_to=http%3A%2F%2Flocalhost%3A3000%2F`, base)).toBe(
      `${base}/functions/v1/auth-email-gate?action=otp&redirect_to=http%3A%2F%2Flocalhost%3A3000%2F`,
    );
    expect(resolveGuardedAuthGateUrl(`${base}/auth/v1/signup`, base)).toBe(
      `${base}/functions/v1/auth-email-gate?action=signup`,
    );
    expect(resolveGuardedAuthGateUrl(`${base}/auth/v1/recover`, base)).toBe(
      `${base}/functions/v1/auth-email-gate?action=recover`,
    );
    expect(resolveGuardedAuthGateUrl(`${base}/auth/v1/resend`, base)).toBe(
      `${base}/functions/v1/auth-email-gate?action=resend`,
    );
    // Password sign-in / token refresh / verify OTP pass straight through
    expect(resolveGuardedAuthGateUrl(`${base}/auth/v1/token?grant_type=password`, base)).toBeNull();
    expect(resolveGuardedAuthGateUrl(`${base}/auth/v1/verify`, base)).toBeNull();
    expect(resolveGuardedAuthGateUrl('https://evil.example/auth/v1/otp', base)).toBeNull();
  });

  test('persists rate-limit cooldowns without storing raw email PII and parses Retry-After seconds', () => {
    setAuthRateCooldown('otp:test@bce.ac.in', 45);
    expect(JSON.stringify(localStorage)).not.toContain('test@bce.ac.in');
    const remaining = getAuthRateCooldownSeconds('otp:test@bce.ac.in');
    expect(remaining).toBeGreaterThan(40);
    expect(remaining).toBeLessThanOrEqual(45);

    expect(parseRetryAfterSeconds({ message: 'Too many requests (Try again in 52s)' })).toBe(52);
    expect(parseRetryAfterSeconds({ retryAfterSeconds: 120 })).toBe(120);
  });

  test('invalidateCachedDeviceToken clears cached token and guardedSupabaseFetch/fetchAuthSignInMode auto-refresh on X-Device-Token-Status', async () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const origUrl = process.env.REACT_APP_SUPABASE_URL;
    const origKey = process.env.REACT_APP_SUPABASE_ANON_KEY;
    const origFetch = window.fetch;
    process.env.REACT_APP_SUPABASE_URL = 'https://proj.supabase.co';
    process.env.REACT_APP_SUPABASE_ANON_KEY = 'anon-key';

    let initCallCount = 0;
    window.fetch = jest.fn(async (url) => {
      if (String(url).includes('/functions/v1/device-init')) {
        initCallCount += 1;
        return new Response(
          JSON.stringify({
            device_id: 'dev-rot-1234567890',
            device_token: `v1.tok.${initCallCount}`,
            expires_at: futureExp,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (String(url).includes('action=provider-check')) {
        return new Response(JSON.stringify({ mode: 'otp' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-Device-Token-Status': 'refresh_recommended',
          },
        });
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Token-Status': 'invalid',
        },
      });
    });

    try {
      await ensureDeviceHeaders({
        supabaseUrl: 'https://proj.supabase.co',
        supabaseAnonKey: 'anon-key',
      });
      expect(initCallCount).toBe(1);

      invalidateCachedDeviceToken();
      await ensureDeviceHeaders({
        supabaseUrl: 'https://proj.supabase.co',
        supabaseAnonKey: 'anon-key',
      });
      expect(initCallCount).toBe(2);

      let clientMod;
      jest.isolateModules(() => {
        clientMod = require('./supabaseClient');
      });

      await clientMod.fetchAuthSignInMode('student@bce.ac.in', 'turnstile-tok');
      await new Promise((r) => setTimeout(r, 10));
      expect(initCallCount).toBe(3);

      await clientMod.guardedSupabaseFetch('https://proj.supabase.co/auth/v1/otp', {
        method: 'POST',
        body: JSON.stringify({ email: 'student@bce.ac.in' }),
      });
      await new Promise((r) => setTimeout(r, 10));
      expect(initCallCount).toBe(4);
    } finally {
      window.fetch = origFetch;
      if (origUrl === undefined) delete process.env.REACT_APP_SUPABASE_URL;
      else process.env.REACT_APP_SUPABASE_URL = origUrl;
      if (origKey === undefined) delete process.env.REACT_APP_SUPABASE_ANON_KEY;
      else process.env.REACT_APP_SUPABASE_ANON_KEY = origKey;
    }
  });
});
