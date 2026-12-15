import { createClient } from '@supabase/supabase-js';
import { ensureDeviceHeaders, getCachedDeviceHeaders, invalidateCachedDeviceToken } from './deviceIdentity';
import { DEFAULT_FETCH_TIMEOUT_MS, fetchWithTimeout } from './fetchWithTimeout';

export { fetchWithTimeout };

const supabaseUrl = (process.env.REACT_APP_SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.REACT_APP_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const SESSION_EXPIRED_NOTICE_KEY = 'technoriti_session_expired_notice';

const AUTH_EMAIL_GATE_ACTIONS = new Set(['signup', 'otp', 'recover', 'resend']);

export function resolveGuardedAuthGateUrl(rawUrl, configuredSupabaseUrl) {
  if (!rawUrl || !configuredSupabaseUrl) return null;
  try {
    const reqUrl = new URL(rawUrl);
    const baseUrl = new URL(configuredSupabaseUrl);
    if (reqUrl.origin !== baseUrl.origin) return null;
    const basePath = baseUrl.pathname.replace(/\/+$/, '');
    const authPrefix = `${basePath}/auth/v1/`;
    if (!reqUrl.pathname.startsWith(authPrefix)) return null;
    const action = reqUrl.pathname.slice(authPrefix.length).replace(/\/+$/, '').toLowerCase();
    if (!AUTH_EMAIL_GATE_ACTIONS.has(action)) return null;

    const gateUrl = new URL(`${configuredSupabaseUrl.replace(/\/+$/, '')}/functions/v1/auth-email-gate`);
    gateUrl.searchParams.set('action', action);
    reqUrl.searchParams.forEach((value, key) => {
      if (key !== 'action') {
        gateUrl.searchParams.append(key, value);
      }
    });
    return gateUrl.toString();
  } catch {
    return null;
  }
}

export async function guardedSupabaseFetch(input, init = {}) {
  const doFetch = (...args) =>
    typeof window !== 'undefined' && typeof window.fetch === 'function'
      ? window.fetch(...args)
      : fetch(...args);
  const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
  const method = String(init?.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
  const isStorageUrl = String(rawUrl || '').includes('/storage/v1/');
  const timeoutMs = isStorageUrl ? 60000 : DEFAULT_FETCH_TIMEOUT_MS;
  const gateUrl = method === 'POST' ? resolveGuardedAuthGateUrl(rawUrl, supabaseUrl) : null;

  if (!gateUrl) {
    return await fetchWithTimeout(doFetch, input, init, timeoutMs);
  }

  const deviceHeaders = await ensureDeviceHeaders({
    supabaseUrl,
    supabaseAnonKey,
    fetchImpl: doFetch,
  });

  const mergedHeaders = new Headers(
    init?.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined),
  );
  if (!mergedHeaders.has('apikey') && supabaseAnonKey) {
    mergedHeaders.set('apikey', supabaseAnonKey);
  }
  for (const [k, v] of Object.entries(deviceHeaders)) {
    if (v) mergedHeaders.set(k, v);
  }

  let body = init?.body;
  if (body === undefined && typeof Request !== 'undefined' && input instanceof Request) {
    body = await input.clone().text();
  }

  const response = await fetchWithTimeout(
    doFetch,
    gateUrl,
    {
      ...init,
      method: 'POST',
      headers: mergedHeaders,
      body,
    },
    timeoutMs,
  );
  const tokenStatus = response?.headers?.get?.('X-Device-Token-Status');
  if (tokenStatus === 'invalid' || tokenStatus === 'refresh_recommended') {
    invalidateCachedDeviceToken();
    void ensureDeviceHeaders({
      supabaseUrl,
      supabaseAnonKey,
      fetchImpl: doFetch,
      forceRefresh: true,
    });
  }
  return response;
}

function markSessionExpiredNotice() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(SESSION_EXPIRED_NOTICE_KEY, '1');
    }
  } catch (_) {}
}

export function isRegistrationOpen() {
  const raw = String(process.env.REACT_APP_REGISTRATION_OPEN ?? '').trim().toLowerCase();
  return raw !== 'false';
}

export function isPrizesVisible() {
  return String(process.env.REACT_APP_SHOW_PRIZES || '').trim().toLowerCase() === 'true';
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        fetch: guardedSupabaseFetch,
      },
      auth: {
        flowType: 'pkce',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export const UPI_CONFIG = {
  vpa: (process.env.REACT_APP_UPI_VPA || '').trim(),
  payeeName: (process.env.REACT_APP_UPI_PAYEE_NAME || "Technoriti '27, BCE Bhagalpur").trim(),
};

export async function callEdgeFunction(
  functionName,
  { method = 'POST', body, query, isCsv = false, onCsvMeta } = {},
) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Backend not configured. Set REACT_APP_SUPABASE_URL and REACT_APP_SUPABASE_ANON_KEY.');
  }

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !sessionData?.session?.access_token) {
    if (sessionErr) {
      console.error('[supabaseClient] getSession error before edge call:', sessionErr.message || sessionErr);
    }
    if (sessionData?.session || sessionErr) {
      markSessionExpiredNotice();
    }
    const localRes = await supabase.auth.signOut({ scope: 'local' }).catch((e) => ({ error: e }));
    if (localRes?.error) {
      console.error('[supabaseClient] Local signOut failed:', localRes.error?.message || localRes.error);
    }
    const authErr = new Error('Your session has expired. Please sign in again.');
    authErr.code = 'UNAUTHORIZED';
    authErr.status = 401;
    if (sessionErr) authErr.cause = sessionErr;
    throw authErr;
  }

  const url = new URL(`${supabaseUrl}/functions/v1/${functionName}`);
  if (query && typeof query === 'object') {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers = {
    apikey: supabaseAnonKey,
    Authorization: `Bearer ${sessionData.session.access_token}`,
    ...getCachedDeviceHeaders(),
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 20000) : null;
  let response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller?.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Request timed out. Please check your connection and retry.');
      timeoutErr.code = 'TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  if (response.status === 401) {
    // Clear stale client session cleanly on expired/revoked token
    markSessionExpiredNotice();
    const localRes = await supabase.auth.signOut({ scope: 'local' }).catch((e) => ({ error: e }));
    if (localRes?.error) {
      console.error('[supabaseClient] Local signOut on 401 failed:', localRes.error?.message || localRes.error);
    }
  }

  if (isCsv && response.ok) {
    if (typeof onCsvMeta === 'function') {
      onCsvMeta({
        totalCount: Number(response.headers.get('X-Total-Count') || 0),
        truncated: response.headers.get('X-Export-Truncated') === 'true',
      });
    }
    return await response.text();
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const msg = payload?.error?.message || `Request failed (${response.status})`;
    const err = new Error(msg);
    err.status = response.status;
    err.code = payload?.error?.code || 'API_ERROR';
    const retryHdr = Number(response.headers?.get?.('Retry-After'));
    const retryBody = Number(payload?.error?.retry_after_seconds);
    if (Number.isFinite(retryBody) && retryBody > 0) {
      err.retryAfterSeconds = retryBody;
    } else if (Number.isFinite(retryHdr) && retryHdr > 0) {
      err.retryAfterSeconds = retryHdr;
    }
    throw err;
  }

  if (payload === null) {
    const parseErr = new Error('Received an invalid response from the server.');
    parseErr.code = 'INVALID_RESPONSE';
    throw parseErr;
  }

  return payload;
}

export function getWebsiteDocumentUrl(doc) {
  const storagePath =
    typeof doc?.storage_path === 'string' ? doc.storage_path.trim().replace(/^\/+/, '') : '';
  const origin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';

  if (storagePath) {
    return `${origin}/files/${storagePath}`;
  }
  if (typeof doc?.file_url === 'string' && doc.file_url) {
    const marker = '/storage/v1/object/public/official-documents/';
    const idx = doc.file_url.indexOf(marker);
    if (idx !== -1) {
      return `${origin}/files/${doc.file_url.slice(idx + marker.length)}`;
    }
    return doc.file_url;
  }
  return '';
}

const PUBLIC_DOCS_SELECT =
  'id,title,description,category,storage_path,file_url,file_name,format_label,mime_type,size_bytes,is_pinned,uploader_name,created_at';

/**
 * Fetches published notices/files cleanly for both signed-in and logged-out visitors.
 * If a visitor's stored user JWT is expired/invalid and causes PostgREST to reject the
 * normal client query, falls back to an unauthenticated anon-key REST request.
 */
export async function fetchPublicOfficialDocuments() {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }

  try {
    const { data, error } = await supabase
      .from('official_documents')
      .select(PUBLIC_DOCS_SELECT)
      .eq('is_active', true)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      return { data, error: null };
    }
  } catch {
    // Fall through to anonymous REST fallback below
  }

  try {
    const restUrl =
      `${supabaseUrl}/rest/v1/official_documents` +
      `?select=${encodeURIComponent(PUBLIC_DOCS_SELECT)}` +
      `&is_active=eq.true&order=is_pinned.desc,created_at.desc`;

    const boundFetch =
      typeof window !== 'undefined' && typeof window.fetch === 'function'
        ? window.fetch.bind(window)
        : fetch;
    const response = await fetchWithTimeout(
      boundFetch,
      restUrl,
      {
        method: 'GET',
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
        },
      },
      12000,
    );

    if (!response.ok) {
      return {
        data: [],
        error: new Error(`Failed to fetch public documents (${response.status})`),
      };
    }

    const rows = await response.json();
    return {
      data: Array.isArray(rows) ? rows : [],
      error: null,
    };
  } catch (err) {
    return {
      data: [],
      error: err instanceof Error ? err : new Error('Failed to fetch public documents.'),
    };
  }
}

const PUBLIC_COMPETITIONS_SELECT =
  'id,num_id,title,category,category_id,description,fee_type,fee_inr,min_team_size,max_team_size,prize_pool,first_prize,second_prize,third_prize,event_date,event_time,venue,coordinator,coordinator_phone,cover_img,faq_questions,faq_answers,is_active,is_visible';

/**
 * Fetches publicly visible competitions cleanly for both signed-in and logged-out visitors,
 * falling back to an anonymous REST query if a stale session JWT causes PostgREST rejection.
 */
export async function fetchPublicCompetitionsCatalog() {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }

  try {
    const { data, error } = await supabase
      .from('competitions')
      .select(PUBLIC_COMPETITIONS_SELECT)
      .eq('is_visible', true)
      .order('num_id', { ascending: true });

    if (!error && Array.isArray(data)) {
      return { data, error: null };
    }
  } catch {
    // Fall through to anonymous REST fallback below
  }

  try {
    const restUrl =
      `${supabaseUrl}/rest/v1/competitions` +
      `?select=${encodeURIComponent(PUBLIC_COMPETITIONS_SELECT)}` +
      `&is_visible=eq.true&order=num_id.asc`;

    const boundFetch =
      typeof window !== 'undefined' && typeof window.fetch === 'function'
        ? window.fetch.bind(window)
        : fetch;
    const response = await fetchWithTimeout(
      boundFetch,
      restUrl,
      {
        method: 'GET',
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
        },
      },
      12000,
    );

    if (!response.ok) {
      return {
        data: [],
        error: new Error(`Failed to fetch public competitions (${response.status})`),
      };
    }

    const rows = await response.json();
    return {
      data: Array.isArray(rows) ? rows : [],
      error: null,
    };
  } catch (err) {
    return {
      data: [],
      error: err instanceof Error ? err : new Error('Failed to fetch public competitions.'),
    };
  }
}

/**
 * Fetches whether event registration, account sign-up, and participant sign-in
 * are publicly open from pricing_settings.
 * Falls back to isRegistrationOpen() env default when unconfigured or offline.
 */
export async function fetchPublicRegistrationStatus() {
  const envFallback = isRegistrationOpen();
  const envPrizesFallback = isPrizesVisible();
  const fallbackPayload = {
    registrationOpen: envFallback,
    signupOpen: envFallback,
    signinOpen: true,
    prizesVisible: envPrizesFallback,
    registrationClosesAt: null,
    fromServer: false,
    error: null,
  };
  const failClosedPayload = {
    registrationOpen: false,
    signupOpen: false,
    signinOpen: true,
    prizesVisible: envPrizesFallback,
    registrationClosesAt: null,
    fromServer: false,
    error: null,
  };
  const effectiveUrl = supabaseUrl || (process.env.REACT_APP_SUPABASE_URL || '').trim();
  const effectiveKey = supabaseAnonKey || (process.env.REACT_APP_SUPABASE_ANON_KEY || '').trim();
  const effectiveConfigured = Boolean(effectiveUrl && effectiveKey);
  if (!effectiveConfigured) {
    return fallbackPayload;
  }

  const normalizeRow = (row) => {
    const rawOpen = typeof row.registration_open === 'boolean' ? row.registration_open : envFallback;
    const closesAt =
      typeof row.registration_closes_at === 'string' && row.registration_closes_at.trim()
        ? row.registration_closes_at.trim()
        : null;
    const closesMs = closesAt ? Date.parse(closesAt) : NaN;
    const isPastClose = Boolean(closesAt) && (Number.isNaN(closesMs) || closesMs <= Date.now());
    return {
      registrationOpen: rawOpen && !isPastClose,
      signupOpen: typeof row.signup_open === 'boolean' ? row.signup_open : envFallback,
      signinOpen: typeof row.signin_open === 'boolean' ? row.signin_open : true,
      prizesVisible: typeof row.prizes_visible === 'boolean' ? row.prizes_visible : envPrizesFallback,
      registrationClosesAt: closesAt,
      fromServer: true,
      error: null,
    };
  };

  const isMissingColError = (err) => {
    const code = String(err?.code || '');
    const msg = String(err?.message || '');
    return code === '42703' || /column .* does not exist/i.test(msg);
  };

  const selectVariants = [
    'registration_open, signup_open, signin_open, prizes_visible, registration_closes_at',
    'registration_open, signup_open, signin_open, prizes_visible',
    'registration_open, signup_open, signin_open',
  ];

  let lastError = null;
  if (isSupabaseConfigured && supabase) {
    for (let i = 0; i < selectVariants.length; i += 1) {
      try {
        const { data, error } = await supabase
          .from('pricing_settings')
          .select(selectVariants[i])
          .eq('id', 'default')
          .maybeSingle();

        if (!error && data && typeof data.registration_open === 'boolean') {
          return normalizeRow(data);
        }
        if (!error && !data) {
          lastError = new Error('Registration status row missing.');
          break;
        }
        if (error && !isMissingColError(error)) {
          lastError = error;
          break;
        }
      } catch (err) {
        lastError = err;
        break;
      }
    }
  }

  if (lastError?.code === 'TIMEOUT') {
    return {
      ...failClosedPayload,
      error: lastError,
    };
  }

  const boundFetch =
    typeof window !== 'undefined' && typeof window.fetch === 'function'
      ? window.fetch.bind(window)
      : fetch;

  for (const cols of [
    'registration_open,signup_open,signin_open,prizes_visible,registration_closes_at',
    'registration_open,signup_open,signin_open,prizes_visible',
    'registration_open,signup_open,signin_open',
  ]) {
    try {
      const restUrl =
        `${effectiveUrl}/rest/v1/pricing_settings` +
        `?select=${cols}&id=eq.default`;

      const response = await fetchWithTimeout(
        boundFetch,
        restUrl,
        {
          method: 'GET',
          headers: {
            apikey: effectiveKey,
            Authorization: `Bearer ${effectiveKey}`,
          },
        },
        10000,
      );

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        lastError = new Error(`Failed to fetch registration status (${response.status})`);
        if (response.status === 400 && /does not exist|42703/i.test(errBody)) {
          continue;
        }
        break;
      }

      const rows = await response.json();
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (row && typeof row.registration_open === 'boolean') {
        return normalizeRow(row);
      }
      return {
        ...failClosedPayload,
        error: lastError || new Error('Registration status row missing or invalid.'),
      };
    } catch (err) {
      lastError = err;
      break;
    }
  }
  return {
    ...failClosedPayload,
    error: lastError || new Error('Unable to confirm registration status right now.'),
  };
}

/**
 * Checks whether a team name is available across all given competition IDs.
 * Returns { available: boolean, conflicting_competition_ids: string[] }.
 */
export async function checkTeamNameAvailability(
  teamName,
  competitionIds = [],
  excludeRegistrationId = null,
) {
  const cleaned = String(teamName || '').trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2) {
    return { available: false, reason: 'TOO_SHORT', conflicting_competition_ids: [] };
  }
  if (!isSupabaseConfigured || !supabase) {
    return { available: true, offlineSkipped: true, conflicting_competition_ids: [] };
  }

  const payload = {
    p_team_name: cleaned,
    p_competition_ids: Array.isArray(competitionIds) ? competitionIds.filter(Boolean) : [],
    p_exclude_registration_id: excludeRegistrationId || null,
  };

  try {
    const { data, error } = await supabase.rpc('check_team_name_availability', payload);
    if (!error && data && typeof data.available === 'boolean') {
      return data;
    }
  } catch {
    // Fall through to anonymous REST RPC fallback below
  }

  const boundFetch =
    typeof window !== 'undefined' && typeof window.fetch === 'function'
      ? window.fetch.bind(window)
      : fetch;
  const response = await fetchWithTimeout(
    boundFetch,
    `${supabaseUrl}/rest/v1/rpc/check_team_name_availability`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
      body: JSON.stringify(payload),
    },
    10000,
  );

  if (!response.ok) {
    throw new Error(`Could not verify team name availability (${response.status})`);
  }

  const data = await response.json();
  return data && typeof data.available === 'boolean'
    ? data
    : { available: true, conflicting_competition_ids: [] };
}

/**
 * Checks whether the currently authenticated user has a password configured.
 * Returns { hasPassword: boolean | null, error: unknown }.
 */
export async function fetchMyAuthPasswordStatus(client = supabase) {
  if (!client || typeof client.rpc !== 'function') {
    return { hasPassword: null, error: null };
  }
  try {
    const { data, error } = await client.rpc('get_my_auth_password_status');
    if (error) {
      return { hasPassword: null, error };
    }
    return {
      hasPassword: typeof data?.has_password === 'boolean' ? data.has_password : null,
      error: null,
    };
  } catch (err) {
    return { hasPassword: null, error: err };
  }
}

/**
 * Returns true when Supabase credentials and fetch are available for live provider checks.
 */
export function canCheckAuthSignInMode() {
  const baseUrl = String(process.env.REACT_APP_SUPABASE_URL || supabaseUrl || '').trim();
  const anonKey = String(process.env.REACT_APP_SUPABASE_ANON_KEY || supabaseAnonKey || '').trim();
  const doFetch =
    typeof window !== 'undefined' && typeof window.fetch === 'function'
      ? window.fetch
      : typeof fetch === 'function'
        ? fetch
        : null;
  return Boolean(baseUrl && anonKey && doFetch);
}

const AUTH_SIGNIN_MODES = new Set(['new', 'password', 'google_only', 'otp_only', 'unconfirmed']);

/**
 * Checks whether an email account exists and whether it uses Password, Google-only OAuth,
 * passwordless Email OTP, or is unconfirmed/new.
 * Falls back safely with checked: false when offline, unconfigured, or rate-limited.
 */
export async function fetchAuthSignInMode(email, captchaToken) {
  const fallback = { exists: null, mode: 'password', hasGoogle: false, hasPassword: false, checked: false };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const baseUrl = String(process.env.REACT_APP_SUPABASE_URL || supabaseUrl || '').trim();
  const anonKey = String(process.env.REACT_APP_SUPABASE_ANON_KEY || supabaseAnonKey || '').trim();
  const doFetch =
    typeof window !== 'undefined' && typeof window.fetch === 'function'
      ? window.fetch.bind(window)
      : typeof fetch === 'function'
        ? fetch
        : null;

  if (!cleanEmail || !baseUrl || !anonKey || !doFetch) {
    return fallback;
  }

  let timeoutId = null;
  try {
    const deviceHeaders = await ensureDeviceHeaders({
      supabaseUrl: baseUrl,
      supabaseAnonKey: anonKey,
      fetchImpl: doFetch,
    });
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) {
      timeoutId = setTimeout(() => controller.abort(), 7000);
    }
    const gateUrl = `${baseUrl.replace(/\/+$/, '')}/functions/v1/auth-email-gate?action=provider-check`;
    const payload = captchaToken
      ? { email: cleanEmail, gotrue_meta_security: { captcha_token: captchaToken } }
      : { email: cleanEmail };
    const res = await doFetch(gateUrl, {
      method: 'POST',
      ...(controller ? { signal: controller.signal } : {}),
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        ...deviceHeaders,
      },
      body: JSON.stringify(payload),
    });
    const tokenStatus = res?.headers?.get?.('X-Device-Token-Status');
    if (tokenStatus === 'invalid' || tokenStatus === 'refresh_recommended') {
      invalidateCachedDeviceToken();
      void ensureDeviceHeaders({
        supabaseUrl: baseUrl,
        supabaseAnonKey: anonKey,
        fetchImpl: doFetch,
        forceRefresh: true,
      });
    }
    if (!res || !res.ok) {
      if (res && (res.status === 403 || res.status === 503)) {
        const errData = await res.json().catch(() => null);
        if (errData?.error_code === 'captcha_failed' || errData?.error_code === 'captcha_unconfigured') {
          return {
            ...fallback,
            captchaError:
              errData?.msg || 'Security check failed. Please complete the verification and try again.',
          };
        }
      }
      return fallback;
    }
    const data = await res.json();
    const mode = AUTH_SIGNIN_MODES.has(data?.mode) ? data.mode : 'password';
    const exists = typeof data?.exists === 'boolean' ? data.exists : mode !== 'new' && mode !== 'unconfirmed';
    return {
      exists,
      mode,
      hasGoogle: Boolean(data?.hasGoogle || mode === 'google_only'),
      hasPassword: Boolean(data?.hasPassword || mode === 'password'),
      checked: true,
    };
  } catch {
    return fallback;
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}
