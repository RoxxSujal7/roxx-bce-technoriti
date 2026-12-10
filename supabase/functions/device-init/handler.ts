import { cleanDeviceId, getIpUaHash, mintDeviceToken, resolveDeviceTokenSecret } from "../_shared/device.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, parseJsonBody } from "../_shared/http.ts";
import { enforceSequentialRateLimits, type RateLimiter } from "../_shared/rateLimit.ts";

export interface DeviceInitDeps {
  rateLimiter: RateLimiter;
  deviceSecret?: string;
}

export function makeDeviceInitHandler(deps: DeviceInitDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["POST"], async (req, corsHeaders) => {
    const ipUaHash = await getIpUaHash(req);

    // Rate-limit token minting strictly per IP + User-Agent so attackers cannot mint unlimited tokens
    // while different phones/laptops behind shared college Wi-Fi stay isolated by User-Agent.
    const rateLimited = await enforceSequentialRateLimits(
      deps.rateLimiter,
      [
        {
          bucketKey: `dev_init_1m:${ipUaHash}`,
          limit: 15,
          windowSeconds: 60,
          message: "Too many device initialization requests. Please wait a minute.",
        },
        {
          bucketKey: `dev_init_1h:${ipUaHash}`,
          limit: 45,
          windowSeconds: 3600,
          message: "Too many device initialization requests from this browser. Please try again later.",
        },
      ],
      corsHeaders,
    );
    if (rateLimited) return rateLimited;

    const parsed = await parseJsonBody<Record<string, unknown>>(req, 4096);
    if (!parsed.ok) {
      return errorResponse(parsed.status, "INVALID_JSON", parsed.message, corsHeaders);
    }

    const headerDeviceId = cleanDeviceId(req.headers.get("x-device-id"));
    const bodyDeviceId = cleanDeviceId(parsed.data.device_id);
    const deviceId = bodyDeviceId ?? headerDeviceId ?? crypto.randomUUID();

    let secret: string;
    try {
      secret = resolveDeviceTokenSecret(deps.deviceSecret);
    } catch {
      return errorResponse(500, "UNCONFIGURED", "Device token service is not configured.", corsHeaders);
    }

    const { token, expiresAt } = await mintDeviceToken({
      deviceId,
      userAgent: req.headers.get("user-agent"),
      secret,
    });

    return jsonResponse(
      {
        device_id: deviceId,
        device_token: token,
        expires_at: expiresAt,
      },
      200,
      corsHeaders,
    );
  }, allowedOrigins);
}
