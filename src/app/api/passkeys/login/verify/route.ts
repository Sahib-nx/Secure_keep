import type { NextRequest } from "next/server";
import {
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { MFA_CHALLENGE_TTL_MS } from "@/lib/constants";
import {
  createSession,
  getKeyEnvelopes,
  hashToken,
  logSecurityEvent,
  newToken,
  publicUser,
  setSessionCookie,
} from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { MfaChallenge, PasskeyCredential, User } from "@/lib/server/models";
import { clientIp, enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import {
  consumeChallenge,
  extractChallenge,
  getWebAuthnConfig,
  nextStoredCounter,
  storedCounterForVerification,
} from "@/lib/server/webauthn";
import { passkeyLoginVerifySchema } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * Verifies a passkey assertion with the registered public key, checks the
 * challenge and signature, updates the signature counter, then either creates a
 * session or (when TOTP MFA is enabled for the account) asks for the second
 * factor first. Authentication never gives the server the vault key: the key
 * bundle is only returned still wrapped by this device's key.
 */
export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    await enforceRateLimit(
      `passkey:login-verify:${clientIp(req)}`,
      RATE_LIMITS.passkeyVerify.limit,
      RATE_LIMITS.passkeyVerify.windowMs,
    );
    const data = await parseBody(req, passkeyLoginVerifySchema);
    const response = data.response as unknown as AuthenticationResponseJSON;
    const challenge = extractChallenge(data.response);

    const consumed = await consumeChallenge(challenge, "authentication");
    if (!consumed) {
      throw new ApiError(400, "This sign-in request expired. Please try again.", "PASSKEY_EXPIRED");
    }

    const credentialId = typeof data.response.id === "string" ? data.response.id : "";
    if (!credentialId || credentialId.length > 512) {
      throw new ApiError(400, "That passkey response is not valid. Try again.", "PASSKEY_INVALID");
    }
    const passkey = await PasskeyCredential.findOne({ credentialId }).lean();
    if (!passkey) {
      throw new ApiError(401, "This passkey is not registered here. Use another passkey or your password.", "PASSKEY_UNKNOWN");
    }

    const user = await User.findById(passkey.userId).lean();
    if (!user) {
      throw new ApiError(401, "This passkey is not registered here. Use another passkey or your password.", "PASSKEY_UNKNOWN");
    }

    const { origin, rpID } = getWebAuthnConfig(req);
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(Buffer.from(passkey.publicKey, "base64url")),
          // Synced passkeys may report non-increasing counters; skip the monotonic
          // check for them and keep strict comparison for single-device passkeys.
          counter: storedCounterForVerification(passkey),
          transports: passkey.transports ?? [],
        },
        requireUserVerification: false,
      });
    } catch {
      await logSecurityEvent(user._id, "auth.login_failed", "Failed passkey sign-in attempt.");
      throw new ApiError(401, "That passkey could not be verified. Try again or use your password.", "PASSKEY_INVALID");
    }
    if (!verification.verified) {
      await logSecurityEvent(user._id, "auth.login_failed", "Failed passkey sign-in attempt.");
      throw new ApiError(401, "That passkey could not be verified. Try again or use your password.", "PASSKEY_INVALID");
    }

    // Once a credential is known to be synced (multi-device), keep treating it as
    // synced even if a later assertion omits the backup flags. This avoids
    // rejecting valid synced passkeys with non-increasing counters.
    const wasSynced = passkey.deviceType === "multiDevice" || passkey.backedUp;
    const nowSynced = wasSynced || verification.authenticationInfo.credentialDeviceType === "multiDevice";
    await PasskeyCredential.updateOne(
      { _id: passkey._id },
      {
        $set: {
          counter: nextStoredCounter(passkey, verification.authenticationInfo.newCounter),
          backedUp: wasSynced || verification.authenticationInfo.credentialBackedUp,
          deviceType: nowSynced ? "multiDevice" : verification.authenticationInfo.credentialDeviceType,
          lastUsedAt: new Date(),
        },
      },
    );

    // Same email-verification rule as password sign-in.
    if (!user.emailVerified) {
      throw new ApiError(403, "Confirm your email address before signing in.", "EMAIL_NOT_VERIFIED");
    }

    const passkeyPayload = {
      id: String(passkey._id),
      credentialId: passkey.credentialId,
      wrappedBundle: passkey.wrappedBundle
        ? { ciphertext: passkey.wrappedBundle.ciphertext, iv: passkey.wrappedBundle.iv }
        : null,
    };

    // Existing account security policy: accounts that turned on TOTP must still
    // complete a TOTP or backup-code step after a valid passkey assertion. No
    // session cookie is issued until that step succeeds.
    if (user.mfaEnabled) {
      const challengeToken = newToken();
      await MfaChallenge.create({
        userId: user._id,
        tokenHash: hashToken(challengeToken),
        attempts: 0,
        expiresAt: new Date(Date.now() + MFA_CHALLENGE_TTL_MS),
      });
      await logSecurityEvent(user._id, "auth.passkey_verified", `Passkey verified (${passkey.deviceName}). Waiting for two-factor code.`);
      return jsonOk({ mfaRequired: true, challengeToken, passkey: passkeyPayload });
    }

    const { token } = await createSession(user._id, req, data.deviceName);
    const envelopes = await getKeyEnvelopes(user._id);
    await logSecurityEvent(user._id, "auth.login", `Signed in with a passkey (${passkey.deviceName}).`);

    const res = jsonOk({
      mfaRequired: false,
      user: publicUser(user),
      envelopes,
      passkey: passkeyPayload,
    });
    setSessionCookie(res, token);
    return res;
  });
}
