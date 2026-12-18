import { getClientIp } from "./rateLimit.ts";

const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{16,64}$/;
export const DEVICE_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const TOKEN_VERSION = "v1";

const encoder = new TextEncoder();

export function cleanDeviceId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return DEVICE_ID_RE.test(trimmed) ? trimmed : null;
}

export function normalizeUserAgent(ua: string | null): string {
  const cleaned = (ua ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return cleaned.slice(0, 240) || "unknown";
}

export async function sha256Hex(input: string, length = 32): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex.slice(0, length);
}

export async function getIpHash(req: Request): Promise<string> {
  return await sha256Hex(getClientIp(req), 24);
}

export async function getIpUaHash(req: Request): Promise<string> {
  const ip = getClientIp(req);
  const ua = normalizeUserAgent(req.headers.get("user-agent"));
  return await sha256Hex(`${ip}|${ua}`, 24);
}

function isLocalDevEnvironment(): boolean {
  const url = (Deno.env.get("SUPABASE_URL") ?? "").trim().toLowerCase();
  const explicitLocal = (Deno.env.get("ALLOW_INSECURE_LOCAL_DEV") ?? "").trim().toLowerCase() === "true";
  return explicitLocal || url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost");
}

export function resolvePreviousDeviceTokenSecrets(override?: string[]): string[] {
  if (Array.isArray(override)) {
    return override.map((s) => s.trim()).filter(Boolean).map((s) => `technoriti:device-token-v1:${s}`);
  }
  const raw = (Deno.env.get("DEVICE_TOKEN_SECRET_PREVIOUS") ?? "").trim();
  if (!raw) return [];
  return raw.split(",").map((s) => s.trim()).filter(Boolean).map((s) => `technoriti:device-token-v1:${s}`);
}

export function resolveDeviceTokenSecret(override?: string): string {
  const explicit = (override ?? Deno.env.get("DEVICE_TOKEN_SECRET") ?? "").trim();
  if (explicit) {
    return `technoriti:device-token-v1:${explicit}`;
  }
  if (override === undefined && isLocalDevEnvironment()) {
    const localFallback = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
    if (localFallback) {
      return `technoriti:device-token-v1:${localFallback}`;
    }
  }
  throw new Error("Server misconfiguration: DEVICE_TOKEN_SECRET missing.");
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toHex(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let hex = "";
  for (let i = 0; i < arr.length; i++) {
    hex += arr[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function fromHex(hex: string): ArrayBuffer | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const buf = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return buf;
}

export async function mintDeviceToken(params: {
  deviceId: string;
  userAgent: string | null;
  secret: string;
  nowSeconds?: number;
  ttlSeconds?: number;
}): Promise<{ token: string; expiresAt: number }> {
  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = params.ttlSeconds ?? DEVICE_TOKEN_TTL_SECONDS;
  const expSec = nowSec + ttl;
  const uaHash = await sha256Hex(normalizeUserAgent(params.userAgent), 12);
  const payload = `${TOKEN_VERSION}.${params.deviceId}.${expSec}.${uaHash}`;
  const key = await importHmacKey(params.secret);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return {
    token: `${payload}.${toHex(sig)}`,
    expiresAt: expSec,
  };
}

export interface DeviceVerificationResult {
  verified: boolean;
  reason: "ok" | "missing" | "malformed" | "expired" | "mismatch" | "bad_sig";
  tokenStatus: "ok" | "refresh_recommended" | "invalid" | "missing";
  deviceIdHash: string | null;
  ipUaHash: string;
  ipHash: string;
}

export async function verifyDeviceRequest(
  req: Request,
  secret: string,
  nowSeconds?: number,
  previousSecretsOverride?: string[],
): Promise<DeviceVerificationResult> {
  const [ipUaHash, ipHash] = await Promise.all([getIpUaHash(req), getIpHash(req)]);
  const headerDeviceId = cleanDeviceId(req.headers.get("x-device-id"));
  const rawToken = (req.headers.get("x-device-token") ?? "").trim();

  if (!rawToken) {
    return { verified: false, reason: "missing", tokenStatus: "missing", deviceIdHash: null, ipUaHash, ipHash };
  }

  const parts = rawToken.split(".");
  if (parts.length !== 5 || parts[0] !== TOKEN_VERSION) {
    return { verified: false, reason: "malformed", tokenStatus: "invalid", deviceIdHash: null, ipUaHash, ipHash };
  }

  const [, tokenDeviceId, expStr, tokenUaHash, sigHex] = parts;
  if (!cleanDeviceId(tokenDeviceId) || !/^\d{10,12}$/.test(expStr) || !/^[0-9a-f]{12}$/i.test(tokenUaHash)) {
    return { verified: false, reason: "malformed", tokenStatus: "invalid", deviceIdHash: null, ipUaHash, ipHash };
  }

  const expSec = Number(expStr);
  const nowSec = nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(expSec) || expSec < nowSec) {
    return { verified: false, reason: "expired", tokenStatus: "invalid", deviceIdHash: null, ipUaHash, ipHash };
  }

  if (headerDeviceId && headerDeviceId !== tokenDeviceId) {
    return { verified: false, reason: "mismatch", tokenStatus: "invalid", deviceIdHash: null, ipUaHash, ipHash };
  }

  const expectedUaHash = await sha256Hex(normalizeUserAgent(req.headers.get("user-agent")), 12);
  if (expectedUaHash !== tokenUaHash.toLowerCase()) {
    return { verified: false, reason: "mismatch", tokenStatus: "invalid", deviceIdHash: null, ipUaHash, ipHash };
  }

  const sigBytes = fromHex(sigHex);
  if (!sigBytes) {
    return { verified: false, reason: "malformed", tokenStatus: "invalid", deviceIdHash: null, ipUaHash, ipHash };
  }

  const payload = `${TOKEN_VERSION}.${tokenDeviceId}.${expStr}.${tokenUaHash}`;
  const payloadBytes = encoder.encode(payload);
  const key = await importHmacKey(secret);
  const validCurrent = await crypto.subtle.verify("HMAC", key, sigBytes, payloadBytes);
  if (validCurrent) {
    const deviceIdHash = await sha256Hex(tokenDeviceId, 24);
    return { verified: true, reason: "ok", tokenStatus: "ok", deviceIdHash, ipUaHash, ipHash };
  }

  for (const prevSecret of resolvePreviousDeviceTokenSecrets(previousSecretsOverride)) {
    const prevKey = await importHmacKey(prevSecret);
    const validPrev = await crypto.subtle.verify("HMAC", prevKey, sigBytes, payloadBytes);
    if (validPrev) {
      const deviceIdHash = await sha256Hex(tokenDeviceId, 24);
      return { verified: true, reason: "ok", tokenStatus: "refresh_recommended", deviceIdHash, ipUaHash, ipHash };
    }
  }

  return { verified: false, reason: "bad_sig", tokenStatus: "invalid", deviceIdHash: null, ipUaHash, ipHash };
}
