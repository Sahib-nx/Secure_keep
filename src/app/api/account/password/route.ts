import type { NextRequest } from "next/server";
import { hashAuthSecret, logSecurityEvent, requireAuth, verifyAuthSecret } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { EncryptionKeyEnvelope, MfaChallenge, SessionModel, User } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { changePasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`password-change:${auth.userId}`, 8, 15 * 60 * 1000);
    const data = await parseBody(req, changePasswordSchema);
    const user = await User.findById(auth.userId).select("+passwordHash").lean();
    if (!user) throw new ApiError(404, "Account not found.", "NOT_FOUND");
    if (!(await verifyAuthSecret(user.passwordHash, data.currentAuthSecret))) {
      throw new ApiError(401, "Your current password is incorrect.", "INVALID_CURRENT_PASSWORD");
    }

    const newPasswordHash = await hashAuthSecret(data.newAuthSecret);
    // Upsert envelopes first so a failure never leaves the account without usable keys.
    await EncryptionKeyEnvelope.bulkWrite([
      {
        updateOne: {
          filter: { userId: auth.userId, kind: "vault" },
          update: { $set: { ciphertext: data.wrappedVaultKey.ciphertext, iv: data.wrappedVaultKey.iv } },
          upsert: true,
        },
      },
      {
        updateOne: {
          filter: { userId: auth.userId, kind: "identity" },
          update: { $set: { ciphertext: data.wrappedIdentityKey.ciphertext, iv: data.wrappedIdentityKey.iv } },
          upsert: true,
        },
      },
    ]);
    await User.updateOne({ _id: auth.userId }, { $set: { passwordHash: newPasswordHash, kdf: data.newKdf } });
    // Sign out every other device. The current session stays active.
    await SessionModel.deleteMany({ userId: auth.userId, _id: { $ne: auth.sessionId } });
    await MfaChallenge.deleteMany({ userId: auth.userId });
    await logSecurityEvent(auth.userId, "account.password_changed", "Password changed. Other sessions were signed out.");
    return jsonOk({ ok: true });
  });
}
