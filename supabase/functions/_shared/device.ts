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

export async function getIpUaHash(req: Request): Promise<string> {
  const ip = getClientIp(req);
  const ua = normalizeUserAgent(req.headers.get("user-agent"));
  return await sha256Hex(`${ip}|${ua}`, 24);
}

export function resolveDeviceTokenSecret(override?: string): string {
  const raw = (override ?? Deno.env.get("DEVICE_TOKEN_SECRET") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  if (!raw) {
    throw new Error("Server misconfiguration: DEVICE_TOKEN_SECRET missing.");
  }
  return `technoriti:device-token-v1:${raw}`;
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
  deviceIdHash: string | null;
  ipUaHash: string;
}

export async function verifyDeviceRequest(
  req: Request,
  secret: string,
  nowSeconds?: number,
): Promise<DeviceVerificationResult> {
  const ipUaHash = await getIpUaHash(req);
  const headerDeviceId = cleanDeviceId(req.headers.get("x-device-id"));
  const rawToken = (req.headers.get("x-device-token") ?? "").trim();

  if (!rawToken) {
    return { verified: false, reason: "missing", deviceIdHash: null, ipUaHash };
  }

  const parts = rawToken.split(".");
  if (parts.length !== 5 || parts[0] !== TOKEN_VERSION) {
    return { verified: false, reason: "malformed", deviceIdHash: null, ipUaHash };
  }

  const [, tokenDeviceId, expStr, tokenUaHash, sigHex] = parts;
  if (!cleanDeviceId(tokenDeviceId) || !/^\d{10,12}$/.test(expStr) || !/^[0-9a-f]{12}$/i.test(tokenUaHash)) {
    return { verified: false, reason: "malformed", deviceIdHash: null, ipUaHash };
  }

  const expSec = Number(expStr);
  const nowSec = nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(expSec) || expSec < nowSec) {
    return { verified: false, reason: "expired", deviceIdHash: null, ipUaHash };
  }

  if (headerDeviceId && headerDeviceId !== tokenDeviceId) {
    return { verified: false, reason: "mismatch", deviceIdHash: null, ipUaHash };
  }

  const expectedUaHash = await sha256Hex(normalizeUserAgent(req.headers.get("user-agent")), 12);
  if (expectedUaHash !== tokenUaHash.toLowerCase()) {
    return { verified: false, reason: "mismatch", deviceIdHash: null, ipUaHash };
  }

  const sigBytes = fromHex(sigHex);
  if (!sigBytes) {
    return { verified: false, reason: "malformed", deviceIdHash: null, ipUaHash };
  }

  const payload = `${TOKEN_VERSION}.${tokenDeviceId}.${expStr}.${tokenUaHash}`;
  const key = await importHmacKey(secret);
  const valid = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(payload));
  if (!valid) {
    return { verified: false, reason: "bad_sig", deviceIdHash: null, ipUaHash };
  }

  const deviceIdHash = await sha256Hex(tokenDeviceId, 24);
  return { verified: true, reason: "ok", deviceIdHash, ipUaHash };
}
