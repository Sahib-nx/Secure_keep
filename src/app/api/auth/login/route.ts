import type { NextRequest } from "next/server";
import { MFA_CHALLENGE_TTL_MS } from "@/lib/constants";
import {
  createSession,
  hashAuthSecret,
  hashToken,
  logSecurityEvent,
  newToken,
  publicUser,
  setSessionCookie,
  verifyAuthSecret,
  getKeyEnvelopes,
} from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { MfaChallenge, User } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { loginSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    await enforceRateLimit(`login:ip:${ip}`, RATE_LIMITS.loginIp.limit, RATE_LIMITS.loginIp.windowMs);
    const data = await parseBody(req, loginSchema);
    await enforceRateLimit(`login:email:${data.email}`, RATE_LIMITS.loginEmail.limit, RATE_LIMITS.loginEmail.windowMs);

    const user = await User.findOne({ email: data.email })
      .select("+passwordHash +mfaSecretEncrypted +mfaBackupCodeHashes")
      .lean();

    if (!user) {
      // Do roughly the same work as a real verification to reduce timing leaks.
      await hashAuthSecret(data.authSecret);
      throw new ApiError(401, "Email or password is incorrect.", "INVALID_CREDENTIALS");
    }

    const valid = await verifyAuthSecret(user.passwordHash, data.authSecret);
    if (!valid) {
      await logSecurityEvent(user._id, "auth.login_failed", "Failed sign-in attempt.");
      throw new ApiError(401, "Email or password is incorrect.", "INVALID_CREDENTIALS");
    }

    if (!user.emailVerified) {
      throw new ApiError(403, "Confirm your email address before signing in.", "EMAIL_NOT_VERIFIED");
    }

    if (user.mfaEnabled) {
      const challengeToken = newToken();
      await MfaChallenge.create({
        userId: user._id,
        tokenHash: hashToken(challengeToken),
        attempts: 0,
        expiresAt: new Date(Date.now() + MFA_CHALLENGE_TTL_MS),
      });
      return jsonOk({ mfaRequired: true, challengeToken });
    }

    const { token } = await createSession(user._id, req, data.deviceName);
    const envelopes = await getKeyEnvelopes(user._id);
    await logSecurityEvent(user._id, "auth.login", "Signed in successfully.");
    const res = jsonOk({ mfaRequired: false, user: publicUser(user), envelopes });
    setSessionCookie(res, token);
    return res;
  });
}
