import { errorResponse, logSecurityEvent } from "./http.ts";

export type UserRole = "super_admin" | "admin" | "coordinator" | "gate_staff" | "participant";

export interface AuthenticatedActor {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  aal?: "aal1" | "aal2";
  hasVerifiedMfaFactor?: boolean;
  enforcePrivilegedMfa?: boolean;
  enforceCoordinatorMfa?: boolean;
}

export interface AuthLookup {
  getUserByToken(token: string): Promise<{
    id: string;
    email?: string;
    aal?: "aal1" | "aal2";
    hasVerifiedMfaFactor?: boolean;
    enforcePrivilegedMfa?: boolean;
    enforceCoordinatorMfa?: boolean;
  } | null>;
  getProfileById(id: string): Promise<AuthenticatedActor | null>;
}

function decodeValidatedJwtAal(token: string): "aal1" | "aal2" | undefined {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return undefined;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as { aal?: unknown };
    if (payload.aal === "aal1" || payload.aal === "aal2") {
      return payload.aal;
    }
  } catch {
    // Ignore malformed payload after token check
  }
  return undefined;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : null;
}

export class AuthBackendError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthBackendError";
  }
}

export async function authenticateRequest(
  req: Request,
  lookup: AuthLookup,
  corsHeaders: Record<string, string>,
): Promise<{ ok: true; actor: AuthenticatedActor } | { ok: false; response: Response }> {
  const token = extractBearerToken(req);
  if (!token) {
    return {
      ok: false,
      response: errorResponse(401, "UNAUTHORIZED", "Authentication required.", corsHeaders),
    };
  }

  let user: Awaited<ReturnType<AuthLookup["getUserByToken"]>>;
  try {
    user = await lookup.getUserByToken(token);
  } catch (err) {
    logSecurityEvent("auth_backend_lookup_failed", {
      stage: "getUserByToken",
      reason: err instanceof Error ? err.message : "unknown",
    });
    return {
      ok: false,
      response: errorResponse(503, "AUTH_UNAVAILABLE", "Authentication service temporarily unavailable.", corsHeaders),
    };
  }

  if (!user || !user.id) {
    logSecurityEvent("auth_invalid_token");
    return {
      ok: false,
      response: errorResponse(401, "INVALID_TOKEN", "Invalid or expired session.", corsHeaders),
    };
  }

  let profile: AuthenticatedActor | null;
  try {
    profile = await lookup.getProfileById(user.id);
  } catch (err) {
    logSecurityEvent("auth_backend_lookup_failed", {
      stage: "getProfileById",
      userId: user.id,
      reason: err instanceof Error ? err.message : "unknown",
    });
    return {
      ok: false,
      response: errorResponse(503, "AUTH_UNAVAILABLE", "Profile store temporarily unavailable.", corsHeaders),
    };
  }

  if (!profile) {
    logSecurityEvent("auth_missing_profile", { userId: user.id });
    return {
      ok: false,
      response: errorResponse(403, "PROFILE_NOT_FOUND", "Account profile unavailable.", corsHeaders),
    };
  }

  if (!profile.is_active) {
    logSecurityEvent("auth_deactivated_account_blocked", { userId: profile.id, role: profile.role });
    return {
      ok: false,
      response: errorResponse(403, "ACCOUNT_DISABLED", "Account access has been deactivated.", corsHeaders),
    };
  }

  return {
    ok: true,
    actor: {
      ...profile,
      aal: user.aal ?? profile.aal,
      hasVerifiedMfaFactor: user.hasVerifiedMfaFactor ?? profile.hasVerifiedMfaFactor,
      enforcePrivilegedMfa: user.enforcePrivilegedMfa ?? profile.enforcePrivilegedMfa,
      enforceCoordinatorMfa: user.enforceCoordinatorMfa ?? profile.enforceCoordinatorMfa,
    },
  };
}

export function requireRole(
  actor: AuthenticatedActor,
  allowedRoles: UserRole[],
  corsHeaders: Record<string, string>,
): Response | null {
  if (!allowedRoles.includes(actor.role)) {
    logSecurityEvent("rbac_denied", { userId: actor.id, actorRole: actor.role, required: allowedRoles });
    return errorResponse(403, "FORBIDDEN", "You do not have permission to perform this action.", corsHeaders);
  }
  return null;
}

export function requirePrivilegedMfa(
  actor: AuthenticatedActor,
  corsHeaders: Record<string, string>,
): Response | null {
  if (!["super_admin", "admin", "coordinator", "gate_staff"].includes(actor.role)) {
    return null;
  }
  const strictAdminMode = Deno.env.get("ENFORCE_PRIVILEGED_MFA") === "true" || actor.enforcePrivilegedMfa === true;
  const strictCoordinatorMode = Deno.env.get("ENFORCE_COORDINATOR_MFA") === "true" || actor.enforceCoordinatorMfa === true;
  if (actor.hasVerifiedMfaFactor && actor.aal !== "aal2") {
    logSecurityEvent("mfa_aal2_required", { userId: actor.id, role: actor.role, reason: "enrolled_factor_unverified" });
    return errorResponse(403, "MFA_REQUIRED", "Multi-factor authentication verification (AAL2) is required.", corsHeaders);
  }
  if (
    ((strictAdminMode && (actor.role === "super_admin" || actor.role === "admin")) ||
      (strictCoordinatorMode && actor.role === "coordinator")) &&
    (!actor.hasVerifiedMfaFactor || actor.aal !== "aal2")
  ) {
    logSecurityEvent("mfa_aal2_required", { userId: actor.id, role: actor.role, reason: "strict_policy" });
    return errorResponse(403, "MFA_REQUIRED", "Privileged accounts must enable and verify TOTP MFA.", corsHeaders);
  }
  return null;
}

const INTERACTIVE_MFA_FACTOR_TYPES = new Set(["totp", "webauthn", "phone"]);

export interface AuthLookupOptions {
  includeMfa?: boolean;
}

// deno-lint-ignore no-explicit-any
export function createSupabaseAuthLookup(adminClient: any, options: AuthLookupOptions = {}): AuthLookup {
  const includeMfa = options.includeMfa !== false;
  return {
    async getUserByToken(token: string) {
      const { data, error } = await adminClient.auth.getUser(token);
      if (error) {
        const status = Number((error as { status?: unknown }).status ?? 0);
        const name = String((error as { name?: unknown }).name ?? "");
        if (status >= 500 || name === "AuthRetryableFetchError") {
          throw new AuthBackendError(`GoTrue getUser error (${status || name})`);
        }
        return null;
      }
      if (!data?.user) return null;
      let hasVerifiedMfaFactor = false;
      let enforcePrivilegedMfa = false;
      let enforceCoordinatorMfa = false;

      if (includeMfa) {
        const factorLookup = async () => {
          if (Array.isArray(data.user.factors)) {
            return data.user.factors.some(
              // deno-lint-ignore no-explicit-any
              (f: any) => f && f.status === "verified" && INTERACTIVE_MFA_FACTOR_TYPES.has(String(f.factor_type ?? "")),
            );
          }
          if (typeof adminClient.auth.admin?.mfa?.listFactors === "function") {
            // Explicit server-side factor lookup so omitted factors field never fails open
            try {
              const { data: fData, error: fErr } = await adminClient.auth.admin.mfa.listFactors({
                userId: data.user.id,
              });
              if (fErr) {
                logSecurityEvent("mfa_factor_lookup_failed", { userId: data.user.id });
                return true;
              }
              const allFactors = Array.isArray(fData?.factors) ? fData.factors : [];
              return allFactors.some(
                // deno-lint-ignore no-explicit-any
                (f: any) => f && f.status === "verified" && INTERACTIVE_MFA_FACTOR_TYPES.has(String(f.factor_type ?? "")),
              );
            } catch {
              logSecurityEvent("mfa_factor_lookup_failed", { userId: data.user.id });
              return true;
            }
          }
          return false;
        };

        const policyLookup = async (): Promise<{ enforcePrivilegedMfa: boolean; enforceCoordinatorMfa: boolean }> => {
          if (typeof adminClient.rpc !== "function") {
            return { enforcePrivilegedMfa: false, enforceCoordinatorMfa: false };
          }
          try {
            const { data: policies, error: rpcErr } = await adminClient.rpc("get_mfa_policies");
            if (!rpcErr && policies && typeof policies === "object") {
              const rec = policies as Record<string, unknown>;
              return {
                enforcePrivilegedMfa: rec.enforce_privileged_mfa === true,
                enforceCoordinatorMfa: rec.enforce_coordinator_mfa === true,
              };
            }
            const errCode = String(rpcErr?.code ?? "");
            if (rpcErr && errCode !== "PGRST202" && errCode !== "42883") {
              // Fail closed on unexpected DB errors for super_admin/admin; keep coordinator fail-open unless explicitly enabled
              return { enforcePrivilegedMfa: true, enforceCoordinatorMfa: false };
            }

            const { data: strictFlag, error: legacyErr } = await adminClient.rpc("get_privileged_mfa_policy");
            if (legacyErr) {
              const legacyCode = String(legacyErr.code ?? "");
              return {
                enforcePrivilegedMfa: legacyCode !== "PGRST202" && legacyCode !== "42883",
                enforceCoordinatorMfa: false,
              };
            }
            return { enforcePrivilegedMfa: strictFlag === true, enforceCoordinatorMfa: false };
          } catch {
            return { enforcePrivilegedMfa: true, enforceCoordinatorMfa: false };
          }
        };

        let policyRes = { enforcePrivilegedMfa: false, enforceCoordinatorMfa: false };
        [hasVerifiedMfaFactor, policyRes] = await Promise.all([factorLookup(), policyLookup()]);
        enforcePrivilegedMfa = policyRes.enforcePrivilegedMfa;
        enforceCoordinatorMfa = policyRes.enforceCoordinatorMfa;
      }

      return {
        id: data.user.id,
        email: data.user.email ?? undefined,
        aal: decodeValidatedJwtAal(token),
        hasVerifiedMfaFactor,
        enforcePrivilegedMfa,
        enforceCoordinatorMfa,
      };
    },
    async getProfileById(id: string) {
      const { data, error } = await adminClient
        .from("profiles")
        .select("id, email, full_name, role, is_active")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        throw new AuthBackendError(`Profile lookup error: ${error.code ?? "DB_ERR"}`);
      }
      if (!data) return null;
      return data as AuthenticatedActor;
    },
  };
}
