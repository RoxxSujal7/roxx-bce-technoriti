import { buildCorsHeaders, getAllowedOrigins } from "./cors.ts";
import { errorResponse, logSecurityEvent } from "./http.ts";

export type RouteHandler = (
  req: Request,
  corsHeaders: Record<string, string>,
) => Promise<Response>;

export function isServerRegistrationOpen(): boolean {
  return Deno.env.get("REGISTRATION_OPEN") === "true";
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
          maybeSingle: () => PromiseLike<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
        };
      };
    };
    const { data, error } = await table
      .select("registration_open")
      .eq("id", "default")
      .maybeSingle();
    if (error || !data || typeof data.registration_open !== "boolean") {
      return null;
    }
    return data.registration_open;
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
  const open = dbOpen === null ? isServerRegistrationOpen() : dbOpen;
  if (!open) {
    logSecurityEvent("registration_closed_blocked");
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
