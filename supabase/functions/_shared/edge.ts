import { buildCorsHeaders, getAllowedOrigins } from "./cors.ts";
import { errorResponse, logSecurityEvent } from "./http.ts";

export type RouteHandler = (
  req: Request,
  corsHeaders: Record<string, string>,
) => Promise<Response>;

export function isServerRegistrationOpen(): boolean {
  return Deno.env.get("REGISTRATION_OPEN") === "true";
}

export function isPricingRowRegistrationOpen(
  data: Record<string, unknown> | null,
  nowMs = Date.now(),
): boolean | null {
  if (!data || typeof data.registration_open !== "boolean") {
    return null;
  }
  if (!data.registration_open) {
    return false;
  }
  const closesAt = data.registration_closes_at;
  if (closesAt !== undefined && closesAt !== null && closesAt !== "") {
    const closesMs = Date.parse(String(closesAt));
    if (Number.isNaN(closesMs) || closesMs <= nowMs) {
      return false;
    }
  }
  return true;
}

export async function fetchDbRegistrationOpen(
  adminClient: {
    from: (table: string) => unknown;
  },
): Promise<boolean | null> {
  try {
    const table = adminClient.from("pricing_settings") as {
      select: (cols: string) => {
        eq: (col: string, val: string) => {
          maybeSingle: () => PromiseLike<{
            data: Record<string, unknown> | null;
            error: { code?: string; message: string } | null;
          }>;
        };
      };
    };
    const res = await table
      .select("registration_open, registration_closes_at")
      .eq("id", "default")
      .maybeSingle();
    if (!res.error) {
      return isPricingRowRegistrationOpen(res.data);
    }
    logSecurityEvent("pricing_settings_fetch_failed", { code: String(res.error.code ?? "DB_ERR") });
    return null;
  } catch {
    return null;
  }
}

export function requireRegistrationOpen(
  corsHeaders: Record<string, string>,
  isOpenOverride?: () => boolean,
): Response | null {
  const open = isOpenOverride ? isOpenOverride() : isServerRegistrationOpen();
  if (!open) {
    logSecurityEvent("registration_closed_blocked");
    return errorResponse(403, "REGISTRATION_CLOSED", "Registrations open soon.", corsHeaders);
  }
  return null;
}

export async function requireDbRegistrationOpen(
  corsHeaders: Record<string, string>,
  checkDbOpen?: () => Promise<boolean | null>,
  isOpenOverride?: () => boolean,
): Promise<Response | null> {
  if (isOpenOverride) {
    return requireRegistrationOpen(corsHeaders, isOpenOverride);
  }
  const dbOpen = checkDbOpen ? await checkDbOpen() : null;
  const open = checkDbOpen ? (dbOpen === true) : isServerRegistrationOpen();
  if (!open) {
    logSecurityEvent("registration_closed_blocked", {
      reason: dbOpen === null && checkDbOpen ? "db_unavailable_fail_closed" : "closed",
    });
    return errorResponse(403, "REGISTRATION_CLOSED", "Registrations open soon.", corsHeaders);
  }
  return null;
}

export function createEdgeHandler(
  allowedMethods: string[],
  handler: RouteHandler,
  allowedOriginsOverride?: string[],
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    const origins = allowedOriginsOverride ?? getAllowedOrigins();
    const { headers: corsHeaders, originAllowed } = buildCorsHeaders(
      req.headers.get("origin"),
      origins,
    );

    if (!originAllowed) {
      logSecurityEvent("cors_origin_rejected", { origin: req.headers.get("origin") });
      return errorResponse(403, "ORIGIN_FORBIDDEN", "Origin is not allowed.", corsHeaders);
    }

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (!allowedMethods.includes(req.method)) {
      return errorResponse(405, "METHOD_NOT_ALLOWED", `Method ${req.method} not allowed.`, corsHeaders);
    }

    try {
      return await handler(req, corsHeaders);
    } catch (err) {
      logSecurityEvent("unhandled_edge_error", {
        message: err instanceof Error ? err.message : "Unknown error",
      });
      return errorResponse(500, "INTERNAL_ERROR", "An unexpected server error occurred.", corsHeaders);
    }
  };
}
