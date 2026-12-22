import type { NextRequest } from "next/server";
import { verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { describeDevice, logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { PasskeyCredential } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import {
  cleanTransports,
  consumeChallenge,
  extractChallenge,
  getWebAuthnConfig,
  passkeyInfo,
} from "@/lib/server/webauthn";
import { passkeyRegisterVerifySchema } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * Verifies the attestation from the browser and stores the credential.
 * The challenge is consumed atomically, so it works only once, even on failure.
 */
export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(
      `passkey:register-verify:${auth.userId}`,
      RATE_LIMITS.passkeyVerify.limit,
      RATE_LIMITS.passkeyVerify.windowMs,
    );
    const data = await parseBody(req, passkeyRegisterVerifySchema);
    const response = data.response as unknown as RegistrationResponseJSON;
    const challenge = extractChallenge(data.response);

    const consumed = await consumeChallenge(challenge, "registration", String(auth.userId));
    if (!consumed) {
      throw new ApiError(400, "This passkey request expired. Please try again.", "PASSKEY_EXPIRED");
    }

    const { origin, rpID } = getWebAuthnConfig(req);
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
      });
    } catch {
      throw new ApiError(400, "We could not verify that passkey. Please try again.", "PASSKEY_INVALID");
    }
    if (!verification.verified || !verification.registrationInfo) {
      throw new ApiError(400, "We could not verify that passkey. Please try again.", "PASSKEY_INVALID");
    }

    const info = verification.registrationInfo;
    const credentialId = info.credential.id;
    const existing = await PasskeyCredential.findOne({ credentialId }).select("_id").lean();
    if (existing) {
      throw new ApiError(409, "This passkey is already registered.", "PASSKEY_EXISTS");
    }

    const transports = cleanTransports(
      (response.response as { transports?: unknown } | undefined)?.transports ?? info.credential.transports,
    );
    let passkey;
    try {
      passkey = await PasskeyCredential.create({
        userId: auth.userId,
        credentialId,
        publicKey: Buffer.from(info.credential.publicKey).toString("base64url"),
        counter: info.credential.counter ?? 0,
        transports,
        deviceName: describeDevice(req, data.deviceName),
        deviceType: info.credentialDeviceType,
        backedUp: info.credentialBackedUp,
        wrappedBundle: data.wrappedBundle,
        lastUsedAt: null,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ApiError(409, "This passkey is already registered.", "PASSKEY_EXISTS");
      }
      throw error;
    }

    await logSecurityEvent(auth.userId, "passkey.registered", `Passkey added: ${passkey.deviceName}.`);
    return jsonOk({ passkey: passkeyInfo(passkey.toObject()) }, { status: 201 });
  });
}
