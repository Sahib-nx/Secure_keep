import type { NextRequest } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { enforceRateLimit, RATE_LIMITS, clientIp } from "@/lib/server/rate-limit";
import { getWebAuthnConfig, storeChallenge } from "@/lib/server/webauthn";

export const runtime = "nodejs";

/**
 * Starts passkey sign-in. No email is required: the browser shows the passkeys
 * that exist for this site (discoverable credentials). There is no allow-list,
 * so this response also reveals nothing about which accounts exist.
 */
export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    await enforceRateLimit(
      `passkey:login-options:${clientIp(req)}`,
      RATE_LIMITS.passkeyOptions.limit,
      RATE_LIMITS.passkeyOptions.windowMs,
    );
    const { rpID } = getWebAuthnConfig(req);
    const options = await generateAuthenticationOptions({
      rpID,
      timeout: 60_000,
      // Required: the device must ask for fingerprint, face, screen lock, or PIN.
      userVerification: "required",
      allowCredentials: [],
    });
    await storeChallenge(options.challenge, "authentication");
    return jsonOk(options);
  });
}
