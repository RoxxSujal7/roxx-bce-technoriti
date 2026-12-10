import { getAllowedOrigins } from "../_shared/cors.ts";
import { resolveDeviceTokenSecret, sha256Hex, verifyDeviceRequest } from "../_shared/device.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { logSecurityEvent, parseJsonBody } from "../_shared/http.ts";
import {
  buildRateLimitResponse,
  enforceSequentialRateLimits,
  getClientIp,
  type RateLimiter,
} from "../_shared/rateLimit.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";

const ALLOWED_ACTIONS = new Set(["signup", "otp", "recover", "resend", "provider-check"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthEmailProvidersInfo {
  found: boolean;
  confirmed?: boolean;
  hasPassword: boolean;
  providers: string[];
}

export interface AuthEmailGateDeps {
  rateLimiter: RateLimiter;
  supabaseUrl: string;
  supabaseAnonKey: string;
  deviceSecret?: string;
  turnstileSecret?: string;
  forwardAuthRequest?: typeof fetch;
  verifyTurnstile?: typeof verifyTurnstileToken;
  lookupEmailProviders?: (email: string) => Promise<AuthEmailProvidersInfo>;
}

function goTrueErrorResponse(
  status: number,
  errorCode: string,
  message: string,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(
    JSON.stringify({
      code: status,
      error_code: errorCode,
      msg: message,
      error: { code: errorCode, message },
    }),
    {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    },
  );
}

function isAllowedRedirectTo(rawRedirect: string, allowedOrigins: string[]): boolean {
  const trimmed = rawRedirect.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    const origin = parsed.origin.replace(/\/+$/, "");
    if (allowedOrigins.length === 0) return false;
    return allowedOrigins.some((allowed) => allowed.replace(/\/+$/, "") === origin);
  } catch {
    return false;
  }
}

export function makeAuthEmailGateHandler(deps: AuthEmailGateDeps, allowedOriginsOverride?: string[]) {
  return createEdgeHandler(["POST"], async (req, corsHeaders) => {
    const url = new URL(req.url);
    const action = (url.searchParams.get("action") ?? "").trim().toLowerCase();

    if (!ALLOWED_ACTIONS.has(action)) {
      return goTrueErrorResponse(400, "validation_failed", "Unsupported authentication email action.", corsHeaders);
    }

    const parsed = await parseJsonBody<Record<string, unknown>>(req, 16_384);
    if (!parsed.ok) {
      return goTrueErrorResponse(parsed.status, "bad_json", parsed.message, corsHeaders);
    }
    const body = parsed.data;

    const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!rawEmail || rawEmail.length > 254 || !EMAIL_RE.test(rawEmail)) {
      return goTrueErrorResponse(400, "validation_failed", "Please enter a valid email address.", corsHeaders);
    }

    // Validate optional redirect_to against allowed CORS origins to prevent open-redirect abuse
    const redirectTo = url.searchParams.get("redirect_to");
    const allowedOrigins = allowedOriginsOverride ?? getAllowedOrigins();
    if (redirectTo && !isAllowedRedirectTo(redirectTo, allowedOrigins)) {
      logSecurityEvent("auth_gate_invalid_redirect", { action });
      return goTrueErrorResponse(400, "validation_failed", "Invalid redirect destination.", corsHeaders);
    }

    let secret: string;
    try {
      secret = resolveDeviceTokenSecret(deps.deviceSecret);
    } catch {
      return goTrueErrorResponse(500, "server_error", "Authentication gate is not configured.", corsHeaders);
    }

    const deviceCheck = await verifyDeviceRequest(req, secret);
    const clientIp = getClientIp(req);

    if (!deviceCheck.verified) {
      logSecurityEvent("auth_gate_unverified_device", {
        action,
        reason: deviceCheck.reason,
      });
    }

    if (action === "provider-check") {
      const checkRules = deviceCheck.verified && deviceCheck.deviceIdHash
        ? [
            {
              bucketKey: `pc_dv5:${deviceCheck.deviceIdHash}`,
              limit: 25,
              windowSeconds: 300,
              message: "Too many sign-in checks from this device. Please wait a moment.",
            },
          ]
        : [
            {
              bucketKey: `pc_uv5:${deviceCheck.ipUaHash}`,
              limit: 10,
              windowSeconds: 300,
              message: "Too many sign-in checks from this browser. Please refresh and try again.",
            },
          ];

      const checkLimited = await enforceSequentialRateLimits(
        deps.rateLimiter,
        checkRules,
        corsHeaders,
        (rule, retryAfterSeconds) => {
          const msg = `${rule.message ?? "Too many requests."} (Try again in ${retryAfterSeconds}s)`;
          return buildRateLimitResponse(retryAfterSeconds, corsHeaders, msg, {
            code: 429,
            error_code: "over_request_rate_limit",
            msg,
          });
        },
      );
      if (checkLimited) return checkLimited;

      let exists = false;
      let mode: "new" | "password" | "google_only" | "otp_only" | "unconfirmed" = "new";
      let hasGoogle = false;
      let hasPassword = false;
      if (deps.lookupEmailProviders) {
        try {
          const info = await deps.lookupEmailProviders(rawEmail);
          hasGoogle = info.providers.includes("google");
          hasPassword = Boolean(info.hasPassword);
          if (info.found) {
            if (info.confirmed === false) {
              exists = false;
              mode = "unconfirmed";
            } else {
              exists = true;
              mode = hasPassword ? "password" : hasGoogle ? "google_only" : "otp_only";
            }
          }
        } catch {
          logSecurityEvent("auth_gate_provider_lookup_error");
        }
      }

      return new Response(JSON.stringify({ exists, mode, hasGoogle, hasPassword }), {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }

    const metaSec =
      body.gotrue_meta_security && typeof body.gotrue_meta_security === "object" && !Array.isArray(body.gotrue_meta_security)
        ? (body.gotrue_meta_security as Record<string, unknown>)
        : null;
    const captchaToken =
      typeof metaSec?.captcha_token === "string"
        ? metaSec.captcha_token
        : typeof body.captcha_token === "string"
          ? body.captcha_token
          : null;

    // Step (b): Verify Cloudflare Turnstile server-side if TURNSTILE_SECRET_KEY is configured
    const turnstileSecret = (deps.turnstileSecret ?? Deno.env.get("TURNSTILE_SECRET_KEY") ?? "").trim();
    if (turnstileSecret) {
      const checkTurnstile = deps.verifyTurnstile ?? verifyTurnstileToken;
      const tRes = await checkTurnstile({
        secretKey: turnstileSecret,
        token: captchaToken,
        remoteIp: clientIp,
      });
      if (!tRes.ok) {
        return goTrueErrorResponse(
          403,
          "captcha_failed",
          "Security check failed. Please complete the verification and try again.",
          corsHeaders,
        );
      }
    }

    const emailHash = await sha256Hex(rawEmail, 24);

    // Step (a): Sequential email + device rate limits (checked shortest-first so 60s retries don't burn 15m/24h quota)
    const rules = [
      {
        bucketKey: `ae_cd:${action}:${emailHash}`,
        limit: 1,
        windowSeconds: 60,
        message: "Please wait before requesting another email for this address.",
      },
      {
        bucketKey: `ae_em15:${emailHash}`,
        limit: 4,
        windowSeconds: 900,
        message: "Too many email requests for this address. Please wait a few minutes.",
      },
      {
        bucketKey: `ae_em24:${emailHash}`,
        limit: 8,
        windowSeconds: 86_400,
        message: "Daily email limit reached for this address. Please try again later.",
      },
      ...(deviceCheck.verified && deviceCheck.deviceIdHash
        ? [
            {
              bucketKey: `ae_dv15:${deviceCheck.deviceIdHash}`,
              limit: 8,
              windowSeconds: 900,
              message: "Too many email requests from this device. Please wait a few minutes.",
            },
            {
              bucketKey: `ae_dv24:${deviceCheck.deviceIdHash}`,
              limit: 20,
              windowSeconds: 86_400,
              message: "Daily email request limit reached for this device.",
            },
          ]
        : [
            {
              bucketKey: `ae_uv15:${deviceCheck.ipUaHash}`,
              limit: 3,
              windowSeconds: 900,
              message: "Too many unverified email requests from this browser. Please refresh and try again.",
            },
            {
              bucketKey: `ae_uv24:${deviceCheck.ipUaHash}`,
              limit: 6,
              windowSeconds: 86_400,
              message: "Daily unverified email request limit reached for this browser.",
            },
          ]),
    ];

    const rateLimited = await enforceSequentialRateLimits(
      deps.rateLimiter,
      rules,
      corsHeaders,
      (rule, retryAfterSeconds) => {
        const msg = `${rule.message ?? "Too many requests."} (Try again in ${retryAfterSeconds}s)`;
        return buildRateLimitResponse(retryAfterSeconds, corsHeaders, msg, {
          code: 429,
          error_code: "over_request_rate_limit",
          msg,
        });
      },
    );
    if (rateLimited) return rateLimited;

    // Prepare payload for Supabase GoTrue /auth/v1/<action>
    const forwardBody: Record<string, unknown> = { ...body, email: rawEmail };
    delete forwardBody.captcha_token;
    if (turnstileSecret) {
      // Turnstile tokens are single-use; if we already verified it above, don't double-spend it at GoTrue
      if (forwardBody.gotrue_meta_security && typeof forwardBody.gotrue_meta_security === "object") {
        const cleanedMeta = { ...(forwardBody.gotrue_meta_security as Record<string, unknown>) };
        delete cleanedMeta.captcha_token;
        forwardBody.gotrue_meta_security = cleanedMeta;
      }
    }

    const upstreamUrl = new URL(`${deps.supabaseUrl.replace(/\/+$/, "")}/auth/v1/${action}`);
    if (redirectTo) {
      upstreamUrl.searchParams.set("redirect_to", redirectTo);
    }

    const upstreamHeaders: Record<string, string> = {
      "Content-Type": "application/json",
      apikey: deps.supabaseAnonKey,
    };
    const userAgent = req.headers.get("user-agent");
    if (userAgent) upstreamHeaders["User-Agent"] = userAgent;

    // Forward real client IP so GoTrue doesn't see every campus request as one Edge Function IP
    if (clientIp !== "unknown") {
      const existingXff = req.headers.get("x-forwarded-for");
      upstreamHeaders["X-Forwarded-For"] = existingXff ? existingXff : clientIp;
      upstreamHeaders["X-Real-IP"] = clientIp;
    }

    const doFetch = deps.forwardAuthRequest ?? fetch;
    let upstreamRes: Response;
    try {
      upstreamRes = await doFetch(upstreamUrl.toString(), {
        method: "POST",
        signal: AbortSignal.timeout(12_000),
        headers: upstreamHeaders,
        body: JSON.stringify(forwardBody),
      });
    } catch {
      logSecurityEvent("auth_gate_upstream_error", { action });
      return goTrueErrorResponse(
        502,
        "upstream_unavailable",
        "Authentication service is temporarily unavailable. Please try again.",
        corsHeaders,
      );
    }

    const upstreamText = await upstreamRes.text();
    const responseHeaders: Record<string, string> = {
      ...corsHeaders,
      "Content-Type": upstreamRes.headers.get("content-type") ?? "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    };
    const retryAfter = upstreamRes.headers.get("retry-after");
    if (retryAfter) {
      responseHeaders["Retry-After"] = retryAfter;
    }

    return new Response(upstreamText, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  }, allowedOriginsOverride);
}
