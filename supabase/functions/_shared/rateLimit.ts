import { jsonResponse, logSecurityEvent } from "./http.ts";

export interface RateLimiter {
  check(bucketKey: string, limit: number, windowSeconds: number): Promise<{
    allowed: boolean;
    retryAfterSeconds: number;
  }>;
}

// deno-lint-ignore no-explicit-any
export function createDbRateLimiter(adminClient: any): RateLimiter {
  return {
    async check(bucketKey: string, limit: number, windowSeconds: number) {
      const { data, error } = await adminClient.rpc("check_and_increment_rate_limit", {
        p_bucket_key: bucketKey,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      });

      if (error || !Array.isArray(data) || data.length === 0) {
        logSecurityEvent("rate_limit_rpc_error", { bucketKey });
        // Fail closed with brief retry to avoid silent bypass on DB fault
        return { allowed: false, retryAfterSeconds: 10 };
      }

      const row = data[0];
      return {
        allowed: Boolean(row.allowed),
        retryAfterSeconds: Number(row.retry_after_seconds ?? windowSeconds),
      };
    },
  };
}

export function getClientIp(req: Request): string {
  // Prefer gateway-populated single-value headers over client-spoofable X-Forwarded-For
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}

export interface RateLimitRule {
  bucketKey: string;
  limit: number;
  windowSeconds: number;
  message?: string;
}

export function buildRateLimitResponse(
  retryAfterSeconds: number,
  corsHeaders: Record<string, string>,
  message = "Too many requests. Please wait before trying again.",
  extras?: Record<string, unknown>,
): Response {
  return new Response(
    JSON.stringify({
      ...(extras ?? {}),
      error: {
        code: "RATE_LIMITED",
        message,
        retry_after_seconds: retryAfterSeconds,
      },
    }),
    {
      status: 429,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Retry-After": String(retryAfterSeconds),
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

export async function enforceRateLimit(
  limiter: RateLimiter,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
  corsHeaders: Record<string, string>,
): Promise<Response | null> {
  const result = await limiter.check(bucketKey, limit, windowSeconds);
  if (!result.allowed) {
    logSecurityEvent("rate_limit_exceeded", { bucketKey, limit, windowSeconds });
    return buildRateLimitResponse(result.retryAfterSeconds, corsHeaders);
  }
  return null;
}

export async function enforceSequentialRateLimits(
  limiter: RateLimiter,
  rules: RateLimitRule[],
  corsHeaders: Record<string, string>,
  buildDeniedResponse?: (rule: RateLimitRule, retryAfterSeconds: number) => Response,
): Promise<Response | null> {
  for (const rule of rules) {
    const result = await limiter.check(rule.bucketKey, rule.limit, rule.windowSeconds);
    if (!result.allowed) {
      logSecurityEvent("rate_limit_exceeded", {
        bucketKey: rule.bucketKey,
        limit: rule.limit,
        windowSeconds: rule.windowSeconds,
      });
      if (buildDeniedResponse) {
        return buildDeniedResponse(rule, result.retryAfterSeconds);
      }
      return buildRateLimitResponse(
        result.retryAfterSeconds,
        corsHeaders,
        rule.message ?? `Too many requests. Please wait ${result.retryAfterSeconds}s before trying again.`,
      );
    }
  }
  return null;
}
