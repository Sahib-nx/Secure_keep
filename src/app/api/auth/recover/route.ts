import type { NextRequest } from "next/server";
import { hashAuthSecret, logSecurityEvent, verifyAuthSecret } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { EncryptionKeyEnvelope, PasskeyCredential, SessionModel, User, WebAuthnChallenge } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { recoverSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    await enforceRateLimit(`recover:ip:${ip}`, RATE_LIMITS.recoverIp.limit, RATE_LIMITS.recoverIp.windowMs);
    const data = await parseBody(req, recoverSchema);
    await enforceRateLimit(`recover:email:${data.email}`, RATE_LIMITS.recoverEmail.limit, RATE_LIMITS.recoverEmail.windowMs);

    const user = await User.findOne({ email: data.email }).select("+recoveryVerifierHash").lean();
    if (!user) {
      await hashAuthSecret(data.recoveryVerifier);
      throw new ApiError(400, "The email or recovery code is not valid.", "RECOVERY_FAILED");
    }
    const valid = await verifyAuthSecret(user.recoveryVerifierHash, data.recoveryVerifier);
    if (!valid) {
      await logSecurityEvent(user._id, "account.recovery_failed", "Failed account recovery attempt.");
      throw new ApiError(400, "The email or recovery code is not valid.", "RECOVERY_FAILED");
    }

    const [newPasswordHash, newRecoveryVerifierHash] = await Promise.all([
      hashAuthSecret(data.newAuthSecret),
      hashAuthSecret(data.newRecoveryVerifier),
    ]);
    // Re-wrap the same vault key with the new password and rotate the recovery bundle
    // to the new recovery code. The old code stops working immediately.
    await EncryptionKeyEnvelope.bulkWrite([
      {
        updateOne: {
          filter: { userId: user._id, kind: "vault" },
          update: { $set: { ciphertext: data.wrappedVaultKey.ciphertext, iv: data.wrappedVaultKey.iv } },
          upsert: true,
        },
      },
      {
        updateOne: {
          filter: { userId: user._id, kind: "identity" },
          update: { $set: { ciphertext: data.wrappedIdentityKey.ciphertext, iv: data.wrappedIdentityKey.iv } },
          upsert: true,
        },
      },
      {
        updateOne: {
          filter: { userId: user._id, kind: "recovery" },
          update: { $set: { ciphertext: data.wrappedRecoveryBundle.ciphertext, iv: data.wrappedRecoveryBundle.iv } },
          upsert: true,
        },
      },
    ]);
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordHash: newPasswordHash,
          kdf: data.newKdf,
          recoveryVerifierHash: newRecoveryVerifierHash,
          emailVerified: true,
          verificationTokenHash: null,
          verificationExpiresAt: null,
          // The recovery kit is the ultimate fallback. MFA must be enrolled again.
          mfaEnabled: false,
          mfaSecretEncrypted: null,
          mfaPendingSecretEncrypted: null,
          mfaBackupCodeHashes: [],
        },
      },
    );
    // Any old session must not survive a recovery reset. Passkeys registered before
    // recovery may belong to lost devices, so they are removed and must be added again.
    await SessionModel.deleteMany({ userId: user._id });
    await PasskeyCredential.deleteMany({ userId: user._id });
    await WebAuthnChallenge.deleteMany({ userId: user._id });
    await logSecurityEvent(
      user._id,
      "account.recovered",
      "Account recovered with the recovery kit. Sessions were signed out, old passkeys were removed, the recovery code was replaced, and two-factor authentication was reset.",
    );

    return jsonOk({ ok: true });
  });
}
