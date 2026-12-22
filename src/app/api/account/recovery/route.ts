import type { NextRequest } from "next/server";
import { logSecurityEvent, requireAuth, verifyAuthSecret } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { EncryptionKeyEnvelope, User } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { hashAuthSecret } from "@/lib/server/auth";
import { regenerateRecoverySchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`recovery-kit:${auth.userId}`, 8, 15 * 60 * 1000);
    const data = await parseBody(req, regenerateRecoverySchema);
    const user = await User.findById(auth.userId).select("+passwordHash").lean();
    if (!user) throw new ApiError(404, "Account not found.", "NOT_FOUND");
    if (!(await verifyAuthSecret(user.passwordHash, data.currentAuthSecret))) {
      throw new ApiError(401, "Your current password is incorrect.", "INVALID_CURRENT_PASSWORD");
    }

    const verifierHash = await hashAuthSecret(data.recoveryVerifier);
    await EncryptionKeyEnvelope.updateOne(
      { userId: auth.userId, kind: "recovery" },
      { $set: { ciphertext: data.wrappedRecoveryBundle.ciphertext, iv: data.wrappedRecoveryBundle.iv } },
      { upsert: true },
    );
    await User.updateOne({ _id: auth.userId }, { $set: { recoveryVerifierHash: verifierHash } });
    await logSecurityEvent(auth.userId, "account.recovery_kit_regenerated", "Recovery kit was replaced. The old code no longer works.");
    return jsonOk({ ok: true });
  });
}
