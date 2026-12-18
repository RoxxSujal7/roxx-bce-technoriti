import { fetchWithTimeout } from './fetchWithTimeout';

const DEVICE_ID_KEY = 'technoriti_device_id_v1';
const DEVICE_TOKEN_KEY = 'technoriti_device_token_v1';
const AUTH_COOLDOWN_KEY = 'technoriti_auth_cooldowns_v1';
const IDB_NAME = 'technoriti_device_store';
const IDB_STORE = 'kv';
const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{16,64}$/;
const TOKEN_REFRESH_BUFFER_SEC = 300; // Refresh 5 minutes before expiry

let memoryDeviceId = null;
let memoryTokenRecord = null;
let idbSyncedDeviceId = null;
let inFlightDeviceInit = null;

function generateRandomDeviceId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (_) {}
  let suffix = '';
  while (suffix.length < 12) {
    suffix += Math.random().toString(36).slice(2) || '0';
  }
  return `dev_${Date.now().toString(36)}_${suffix.slice(0, 16)}`;
}

function readLocal(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch (_) {}
  return null;
}

function writeLocal(key, value) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch (_) {}
}

function openDeviceDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

async function readIdbDeviceId() {
  try {
    const db = await openDeviceDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const getReq = tx.objectStore(IDB_STORE).get(DEVICE_ID_KEY);
      getReq.onsuccess = () => resolve(typeof getReq.result === 'string' ? getReq.result : null);
      getReq.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });
  } catch {
    return null;
  }
}

async function writeIdbDeviceId(value) {
  try {
    const db = await openDeviceDb();
    await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, DEVICE_ID_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Best-effort mirror only
  }
}

function peekExistingSyncDeviceId() {
  if (memoryDeviceId && DEVICE_ID_RE.test(memoryDeviceId)) {
    return memoryDeviceId;
  }
  const stored = readLocal(DEVICE_ID_KEY);
  if (stored && DEVICE_ID_RE.test(stored)) {
    memoryDeviceId = stored;
    return stored;
  }
  return null;
}

export function getOrCreateSyncDeviceId() {
  const existing = peekExistingSyncDeviceId();
  if (existing) {
    return existing;
  }
  const fresh = generateRandomDeviceId();
  memoryDeviceId = fresh;
  writeLocal(DEVICE_ID_KEY, fresh);
  return fresh;
}

export async function getPersistentDeviceId() {
  const local = peekExistingSyncDeviceId();
  if (local) {
    if (idbSyncedDeviceId !== local) {
      const existingIdb = await readIdbDeviceId();
      if (existingIdb !== local) {
        await writeIdbDeviceId(local);
      }
      idbSyncedDeviceId = local;
    }
    return local;
  }
  const fromIdb = await readIdbDeviceId();
  if (fromIdb && DEVICE_ID_RE.test(fromIdb)) {
    memoryDeviceId = fromIdb;
    idbSyncedDeviceId = fromIdb;
    writeLocal(DEVICE_ID_KEY, fromIdb);
    return fromIdb;
  }
  const fresh = getOrCreateSyncDeviceId();
  await writeIdbDeviceId(fresh);
  idbSyncedDeviceId = fresh;
  return fresh;
}

function readCachedTokenRecord(expectedDeviceId) {
  if (
    memoryTokenRecord &&
    memoryTokenRecord.deviceId === expectedDeviceId &&
    typeof memoryTokenRecord.token === 'string' &&
    memoryTokenRecord.expiresAt > Math.floor(Date.now() / 1000) + TOKEN_REFRESH_BUFFER_SEC
  ) {
    return memoryTokenRecord;
  }
  const raw = readLocal(DEVICE_TOKEN_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.deviceId === expectedDeviceId &&
      typeof parsed.token === 'string' &&
      typeof parsed.expiresAt === 'number' &&
      parsed.expiresAt > Math.floor(Date.now() / 1000) + TOKEN_REFRESH_BUFFER_SEC
    ) {
      memoryTokenRecord = parsed;
      return parsed;
    }
  } catch (_) {}
  return null;
}

function writeCachedTokenRecord(record) {
  memoryTokenRecord = record;
  try {
    writeLocal(DEVICE_TOKEN_KEY, JSON.stringify(record));
  } catch (_) {}
}

export function invalidateCachedDeviceToken() {
  memoryTokenRecord = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(DEVICE_TOKEN_KEY);
    }
  } catch (_) {}
}

export function getCachedDeviceHeaders() {
  const deviceId = peekExistingSyncDeviceId();
  if (!deviceId) {
    return {};
  }
  const cached = readCachedTokenRecord(deviceId);
  return cached?.token
    ? { 'X-Device-Id': deviceId, 'X-Device-Token': cached.token }
    : { 'X-Device-Id': deviceId };
}

export async function ensureDeviceHeaders({
  supabaseUrl,
  supabaseAnonKey,
  fetchImpl,
  forceRefresh = false,
} = {}) {
  const deviceId = await getPersistentDeviceId();
  if (!forceRefresh) {
    const cached = readCachedTokenRecord(deviceId);
    if (cached?.token) {
      return {
        'X-Device-Id': deviceId,
        'X-Device-Token': cached.token,
      };
    }
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return { 'X-Device-Id': deviceId };
  }

  if (inFlightDeviceInit) {
    return await inFlightDeviceInit;
  }

  const fallbackFetch = typeof window !== 'undefined' && typeof window.fetch === 'function'
    ? window.fetch.bind(window)
    : typeof fetch === 'function'
      ? fetch
      : null;
  const doFetch = fetchImpl || fallbackFetch;
  if (!doFetch) {
    return { 'X-Device-Id': deviceId };
  }

  inFlightDeviceInit = (async () => {
    try {
      const res = await fetchWithTimeout(
        doFetch,
        `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/device-init`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseAnonKey,
            'X-Device-Id': deviceId,
          },
          body: JSON.stringify({ device_id: deviceId }),
        },
        8000,
      );

      if (!res || !res.ok) {
        return { 'X-Device-Id': deviceId };
      }

      const data = await res.json().catch(() => null);
      if (data && typeof data.device_token === 'string' && typeof data.expires_at === 'number') {
        const finalId = DEVICE_ID_RE.test(String(data.device_id || '')) ? data.device_id : deviceId;
        if (finalId !== deviceId) {
          memoryDeviceId = finalId;
          idbSyncedDeviceId = finalId;
          writeLocal(DEVICE_ID_KEY, finalId);
          await writeIdbDeviceId(finalId);
        }
        writeCachedTokenRecord({
          deviceId: finalId,
          token: data.device_token,
          expiresAt: data.expires_at,
        });
        return {
          'X-Device-Id': finalId,
          'X-Device-Token': data.device_token,
        };
      }
    } catch {
      // Fall back to unsigned device ID (server applies strict unverified fallback bucket)
    } finally {
      inFlightDeviceInit = null;
    }
    return { 'X-Device-Id': deviceId };
  })();

  return await inFlightDeviceInit;
}

export function parseRetryAfterSeconds(error, fallback = 60) {
  if (!error) return fallback;
  if (typeof error.retryAfterSeconds === 'number' && error.retryAfterSeconds > 0) {
    return Math.ceil(error.retryAfterSeconds);
  }
  const msg = String(error.message || error.msg || '');
  const match = msg.match(/(\d+)\s*(?:s|sec|secs|second|seconds)\b/i);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) return Math.min(val, 86_400);
  }
  return fallback;
}

function readCooldownMap() {
  const raw = readLocal(AUTH_COOLDOWN_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function hashScopeKey(scopeKey) {
  // Deterministic non-PII 64-bit FNV-1a hex digest so raw emails are never stored in localStorage
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const s = String(scopeKey || '');
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function setAuthRateCooldown(scopeKey, seconds) {
  if (!scopeKey || !Number.isFinite(seconds) || seconds <= 0) return;
  const hashedKey = hashScopeKey(scopeKey);
  const nowSec = Math.floor(Date.now() / 1000);
  const map = readCooldownMap();
  const next = {};
  for (const [k, exp] of Object.entries(map)) {
    if (typeof exp === 'number' && exp > nowSec) {
      next[k] = exp;
    }
  }
  next[hashedKey] = nowSec + Math.ceil(seconds);
  try {
    writeLocal(AUTH_COOLDOWN_KEY, JSON.stringify(next));
  } catch (_) {}
}

export function getAuthRateCooldownSeconds(scopeKey) {
  if (!scopeKey) return 0;
  const map = readCooldownMap();
  const exp = map[hashScopeKey(scopeKey)];
  if (typeof exp !== 'number') return 0;
  const remaining = exp - Math.floor(Date.now() / 1000);
  return remaining > 0 ? remaining : 0;
}

export function __resetDeviceIdentityForTests() {
  memoryDeviceId = null;
  memoryTokenRecord = null;
  idbSyncedDeviceId = null;
  inFlightDeviceInit = null;
}
