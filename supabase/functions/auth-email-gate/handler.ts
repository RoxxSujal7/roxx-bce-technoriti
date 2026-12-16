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

export interface AuthGatesState {
  signup_open: boolean;
  signin_open: boolean;
}

export interface AuthEmailGateDeps {
  rateLimiter: RateLimiter;
  supabaseUrl: string;
  supabaseAnonKey: string;
  deviceSecret?: string;
  devicePreviousSecrets?: string[];
  turnstileSecret?: string;
  allowTurnstileBypassWhenUnset?: boolean;
  forwardAuthRequest?: typeof fetch;
  verifyTurnstile?: typeof verifyTurnstileToken;
  lookupEmailProviders?: (email: string) => Promise<AuthEmailProvidersInfo>;
  checkAuthGates?: () => Promise<AuthGatesState | null>;
  lookupUserRoleByEmail?: (email: string) => Promise<string | null>;
}

const STAFF_ROLES = new Set(["super_admin", "admin", "coordinator", "gate_staff"]);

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
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) return true;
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

    const deviceCheck = await verifyDeviceRequest(req, secret, undefined, deps.devicePreviousSecrets);
    const clientIp = getClientIp(req);
    const respHeaders =
      deviceCheck.tokenStatus === "invalid" || deviceCheck.tokenStatus === "refresh_recommended"
        ? { ...corsHeaders, "X-Device-Token-Status": deviceCheck.tokenStatus }
        : corsHeaders;

    if (!deviceCheck.verified) {
      logSecurityEvent("auth_gate_unverified_device", {
        action,
        reason: deviceCheck.reason,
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

    // Require Cloudflare Turnstile server-side BEFORE provider-check or any email dispatch.
    // Fail closed when TURNSTILE_SECRET_KEY is unset unless explicit test/local bypass is enabled.
    const turnstileSecret = (deps.turnstileSecret ?? Deno.env.get("TURNSTILE_SECRET_KEY") ?? "").trim();
    const allowLocalBypass = !turnstileSecret && deps.allowTurnstileBypassWhenUnset === true;
    if (!turnstileSecret && !allowLocalBypass) {
      logSecurityEvent("auth_gate_turnstile_unconfigured", { action });
      return goTrueErrorResponse(
        503,
        "captcha_unconfigured",
        "Security verification is temporarily unavailable. Please try again later.",
        respHeaders,
      );
    }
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
          respHeaders,
        );
      }
    }

    const emailHash = await sha256Hex(rawEmail, 24);

    if (action === "provider-check") {
      const checkRules = [
        {
          bucketKey: `pc_em5:${emailHash}`,
          limit: 15,
          windowSeconds: 300,
          message: "Too many sign-in checks for this email address. Please wait a moment.",
        },
        ...(deviceCheck.verified && deviceCheck.deviceIdHash
          ? [
              {
                bucketKey: `pc_dv5:${deviceCheck.deviceIdHash}`,
                limit: 30,
                windowSeconds: 300,
                message: "Too many sign-in checks from this device. Please wait a moment.",
              },
              {
                bucketKey: `pc_ip5:${deviceCheck.ipHash}`,
                limit: 600,
                windowSeconds: 300,
                message: "Too many sign-in checks from this network. Please wait a moment.",
              },
            ]
          : [
              {
                bucketKey: `pc_uv5:${deviceCheck.ipUaHash}`,
                limit: 10,
                windowSeconds: 300,
                message: "Too many sign-in checks from this browser. Please refresh and try again.",
              },
              {
                bucketKey: `pc_uv_ip5:${deviceCheck.ipHash}`,
                limit: 20,
                windowSeconds: 300,
                message: "Too many unverified sign-in checks from this network. Please refresh and try again.",
              },
            ]),
      ];

      const checkLimited = await enforceSequentialRateLimits(
        deps.rateLimiter,
        checkRules,
        respHeaders,
        (rule, retryAfterSeconds) => {
          const msg = `${rule.message ?? "Too many requests."} (Try again in ${retryAfterSeconds}s)`;
          return buildRateLimitResponse(retryAfterSeconds, respHeaders, msg, {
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
          ...respHeaders,
          "Content-Type": "application/json; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }

    // Enforce participant signup_open / staff-exempt signin_open server-side before hitting GoTrue
    if (deps.checkAuthGates) {
      let gates: AuthGatesState | null = null;
      let gateCheckFailed = false;
      try {
        gates = await deps.checkAuthGates();
      } catch {
        gates = null;
        gateCheckFailed = true;
      }

      if (gateCheckFailed || !gates) {
        logSecurityEvent("auth_gate_check_failed", { action });
        return goTrueErrorResponse(
          503,
          "auth_gate_unavailable",
          "Authentication settings could not be verified. Please try again shortly.",
          respHeaders,
        );
      }

      if (action === "signup" && gates.signup_open === false) {
        logSecurityEvent("auth_gate_signup_closed", { action });
        return goTrueErrorResponse(
          403,
          "signup_closed",
          "New account sign-ups are currently closed.",
          respHeaders,
        );
      }

      if (action === "otp" && body.create_user !== false && gates.signup_open === false && deps.lookupEmailProviders) {
        let accountExists = true;
        try {
          const pInfo = await deps.lookupEmailProviders(rawEmail);
          accountExists = Boolean(pInfo.found);
        } catch {
          accountExists = true;
        }
        if (!accountExists) {
          logSecurityEvent("auth_gate_otp_signup_closed", { action });
          return goTrueErrorResponse(
            403,
            "signup_closed",
            "New account sign-ups are currently closed.",
            respHeaders,
          );
        }
      }

      if ((action === "otp" || action === "recover" || action === "resend") && gates.signin_open === false) {
        let resolvedRole: string | null = null;
        if (deps.lookupUserRoleByEmail) {
          try {
            resolvedRole = await deps.lookupUserRoleByEmail(rawEmail);
          } catch {
            resolvedRole = null;
          }
        }
        // Fail open on lookup errors or non-participant/staff roles so staff are never locked out
        if (resolvedRole && !STAFF_ROLES.has(resolvedRole.toLowerCase())) {
          logSecurityEvent("auth_gate_signin_paused", { action });
          return goTrueErrorResponse(
            403,
            "signin_paused",
            "Participant sign-in is currently paused. Staff members can sign in via Admin Login.",
            respHeaders,
          );
        }
      }
    }

    // Step (a): Combine per-email limits, verified device limits, unverified per-IP User-Agent-rotation
    // protections, and generous campus Wi-Fi per-IP ceilings (sized for 200+ students/hour + retries).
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
              limit: 10,
              windowSeconds: 900,
              message: "Too many email requests from this device. Please wait a few minutes.",
            },
            {
              bucketKey: `ae_dv24:${deviceCheck.deviceIdHash}`,
              limit: 25,
              windowSeconds: 86_400,
              message: "Daily email request limit reached for this device.",
            },
            {
              bucketKey: `ae_ip15:${deviceCheck.ipHash}`,
              limit: 800,
              windowSeconds: 900,
              message: "Too many authentication requests from this network. Please wait a few minutes.",
            },
            {
              bucketKey: `ae_ip24:${deviceCheck.ipHash}`,
              limit: 2000,
              windowSeconds: 86_400,
              message: "Daily authentication request limit reached for this network.",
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
              bucketKey: `ae_uv_ip15:${deviceCheck.ipHash}`,
              limit: 12,
              windowSeconds: 900,
              message: "Too many unverified email requests from this network. Please refresh and try again.",
            },
            {
              bucketKey: `ae_uv_ip24:${deviceCheck.ipHash}`,
              limit: 30,
              windowSeconds: 86_400,
              message: "Daily unverified email request limit reached for this network.",
            },
          ]),
    ];

    const rateLimited = await enforceSequentialRateLimits(
      deps.rateLimiter,
      rules,
      respHeaders,
      (rule, retryAfterSeconds) => {
        const msg = `${rule.message ?? "Too many requests."} (Try again in ${retryAfterSeconds}s)`;
        return buildRateLimitResponse(retryAfterSeconds, respHeaders, msg, {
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

    // Always overwrite X-Forwarded-For with verified clientIp so clients cannot spoof gateway IP headers
    if (clientIp !== "unknown") {
      upstreamHeaders["X-Forwarded-For"] = clientIp;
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
        respHeaders,
      );
    }

    const upstreamText = await upstreamRes.text();
    const responseHeaders: Record<string, string> = {
      ...respHeaders,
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
