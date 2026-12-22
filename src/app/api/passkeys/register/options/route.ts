import type { NextRequest } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { APP_NAME } from "@/lib/constants";
import { requireAuth, verifyAuthSecret } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { PasskeyCredential, User } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { getWebAuthnConfig, storeChallenge } from "@/lib/server/webauthn";
import { passkeyRegisterOptionsSchema } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * Starts passkey registration for the signed-in user. Adding a sign-in method is
 * a sensitive change: the caller must re-enter the account password, so a stolen
 * session cookie alone cannot add a new passkey.
 */
export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(
      `passkey:register-options:${auth.userId}`,
      RATE_LIMITS.passkeyOptions.limit,
      RATE_LIMITS.passkeyOptions.windowMs,
    );
    const data = await parseBody(req, passkeyRegisterOptionsSchema);

    const user = await User.findById(auth.userId).select("+passwordHash").lean();
    if (!user) throw new ApiError(404, "Account not found.", "NOT_FOUND");
    if (!(await verifyAuthSecret(user.passwordHash, data.currentAuthSecret))) {
      throw new ApiError(401, "Your password is incorrect.", "INVALID_CURRENT_PASSWORD");
    }

    const { rpID } = getWebAuthnConfig(req);
    const existing = await PasskeyCredential.find({ userId: auth.userId }).select("credentialId transports").lean();

    const options = await generateRegistrationOptions({
      rpName: APP_NAME,
      rpID,
      userName: auth.user.email,
      userID: new TextEncoder().encode(String(auth.userId)),
      userDisplayName: auth.user.name,
      timeout: 60_000,
      attestationType: "none",
      excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports ?? [] })),
      // Discoverable credentials let the user sign in with a passkey without typing an email.
      // Required: creating a passkey must ask for fingerprint, face, screen lock, or PIN.
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });

    await storeChallenge(options.challenge, "registration", String(auth.userId));
    return jsonOk(options);
  });
}
