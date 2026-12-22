import type { NextRequest } from "next/server";
import { EMAIL_VERIFY_TTL_MS } from "@/lib/constants";
import { hashToken, hashAuthSecret, logSecurityEvent, newToken } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { getAppOrigin, getEmailMode, sendVerificationEmail } from "@/lib/server/mail";
import { EncryptionKeyEnvelope, User } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { registerSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    await enforceRateLimit(`register:ip:${ip}`, RATE_LIMITS.register.limit, RATE_LIMITS.register.windowMs);
    const data = await parseBody(req, registerSchema);
    await enforceRateLimit(`register:email:${data.email}`, 5, RATE_LIMITS.register.windowMs);

    // Fail before creating an account when no email path can work.
    getEmailMode();

    const existing = await User.findOne({ email: data.email }).select("_id").lean();
    if (existing) throw new ApiError(409, "An account with this email already exists. Try signing in.", "EMAIL_TAKEN");

    const [passwordHash, recoveryVerifierHash] = await Promise.all([
      hashAuthSecret(data.authSecret),
      hashAuthSecret(data.recoveryVerifier),
    ]);
    const verificationToken = newToken();
    const verificationTokenHash = hashToken(verificationToken);

    let user;
    try {
      user = await User.create({
        name: data.name,
        email: data.email,
        passwordHash,
        kdf: data.kdf,
        publicKeyJwk: data.publicKeyJwk,
        recoveryVerifierHash,
        emailVerified: false,
        verificationTokenHash,
        verificationExpiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ApiError(409, "An account with this email already exists. Try signing in.", "EMAIL_TAKEN");
      }
      throw error;
    }

    try {
      await EncryptionKeyEnvelope.insertMany([
        { userId: user._id, kind: "vault", ...data.wrappedVaultKey },
        { userId: user._id, kind: "identity", ...data.wrappedIdentityKey },
        { userId: user._id, kind: "recovery", ...data.wrappedRecoveryBundle },
      ]);
    } catch (error) {
      await User.deleteOne({ _id: user._id });
      throw error;
    }

    await logSecurityEvent(user._id, "account.created", "Account created. Email verification pending.");

    const verifyUrl = `${getAppOrigin(req)}/verify-email?token=${verificationToken}`;
    let mode: "resend" | "gmail" | "inline";
    try {
      mode = (await sendVerificationEmail(req, data.email, data.name, verifyUrl)).mode;
    } catch (error) {
      if (error instanceof ApiError) {
        throw new ApiError(
          502,
          "Your account was created, but we could not send the verification email. Sign in and choose Resend verification.",
          "MAIL_FAILED",
        );
      }
      throw error;
    }

    return jsonOk(
      {
        ok: true,
        emailSent: mode !== "inline",
        ...(mode === "inline" ? { verificationUrl: verifyUrl } : {}),
      },
      { status: 201 },
    );
  });
}
