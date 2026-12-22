import type { NextRequest } from "next/server";
import {
  createSession,
  getKeyEnvelopes,
  hashToken,
  logSecurityEvent,
  publicUser,
  setSessionCookie,
} from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { MfaChallenge, User } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { consumeBackupCode, decryptMfaSecret, verifyTotp } from "@/lib/server/totp";
import { mfaVerifySchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    await enforceRateLimit(`mfa:ip:${ip}`, RATE_LIMITS.mfa.limit, RATE_LIMITS.mfa.windowMs);
    const data = await parseBody(req, mfaVerifySchema);
    const challenge = await MfaChallenge.findOneAndUpdate(
      { tokenHash: hashToken(data.challengeToken), expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } },
      { new: true },
    ).lean();
    if (!challenge) {
      throw new ApiError(400, "This verification session has expired. Sign in again.", "MFA_EXPIRED");
    }

    const user = await User.findById(challenge.userId)
      .select("+mfaSecretEncrypted +mfaBackupCodeHashes")
      .lean();
    if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
      throw new ApiError(400, "Two-factor authentication is not available for this account.", "MFA_UNAVAILABLE");
    }

    const code = data.code.trim();
    let verified = false;
    let remainingBackupHashes: string[] | null = null;

    if (/^\d{6}$/.test(code)) {
      try {
        const secret = decryptMfaSecret(user.mfaSecretEncrypted);
        verified = verifyTotp(secret, code) !== null;
      } catch {
        verified = false;
      }
    } else {
      remainingBackupHashes = consumeBackupCode(user.mfaBackupCodeHashes ?? [], code);
      verified = remainingBackupHashes !== null;
    }

    if (!verified) {
      throw new ApiError(401, "That code is not valid. Check your authenticator app and try again.", "INVALID_MFA_CODE");
    }

    if (remainingBackupHashes) {
      await User.updateOne({ _id: user._id }, { $set: { mfaBackupCodeHashes: remainingBackupHashes } });
    }
    await MfaChallenge.deleteMany({ userId: user._id });

    const { token } = await createSession(user._id, req, data.deviceName);
    const envelopes = await getKeyEnvelopes(user._id);
    await logSecurityEvent(user._id, "auth.login", "Signed in with two-factor authentication.");
    const res = jsonOk({ mfaRequired: false, user: publicUser(user), envelopes });
    setSessionCookie(res, token);
    return res;
  });
}
