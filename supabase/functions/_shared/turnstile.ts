import { logSecurityEvent } from "./http.ts";

export interface TurnstileResult {
  ok: boolean;
  bypassed?: boolean;
  reason?: string;
}

export async function verifyTurnstileToken(params: {
  secretKey?: string | null;
  token?: string | null;
  remoteIp?: string;
  fetchImpl?: typeof fetch;
  allowBypassWhenUnset?: boolean;
}): Promise<TurnstileResult> {
  const secret = (params.secretKey ?? "").trim();
  if (!secret) {
    if (params.allowBypassWhenUnset) {
      return { ok: true, bypassed: true };
    }
    logSecurityEvent("turnstile_secret_missing");
    return { ok: false, reason: "turnstile_unconfigured" };
  }

  const token = typeof params.token === "string" ? params.token.trim() : "";
  if (!token || token.length > 4096) {
    return { ok: false, reason: "missing_token" };
  }

  const doFetch = params.fetchImpl ?? fetch;
  try {
    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", token);
    if (params.remoteIp && params.remoteIp !== "unknown") {
      form.set("remoteip", params.remoteIp);
    }

    const res = await doFetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });

    if (!res.ok) {
      logSecurityEvent("turnstile_http_error", { status: res.status });
      return { ok: false, reason: "provider_http_error" };
    }

    const data = await res.json() as { success?: boolean; "error-codes"?: string[] };
    if (!data?.success) {
      logSecurityEvent("turnstile_rejected", {
        codes: Array.isArray(data?.["error-codes"]) ? data["error-codes"].slice(0, 4) : [],
      });
      return { ok: false, reason: "verification_failed" };
    }

    return { ok: true };
  } catch {
    logSecurityEvent("turnstile_network_error");
    return { ok: false, reason: "network_error" };
  }
}
