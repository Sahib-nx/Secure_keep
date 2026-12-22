import type { NextRequest } from "next/server";
import { logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { User } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { decryptMfaSecret, encryptMfaSecret, generateBackupCodes, verifyTotp } from "@/lib/server/totp";
import { mfaEnableSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`mfa-enable:${auth.userId}`, 12, 15 * 60 * 1000);
    const data = await parseBody(req, mfaEnableSchema);
    const user = await User.findById(auth.userId).select("+mfaPendingSecretEncrypted").lean();
    if (!user?.mfaPendingSecretEncrypted) {
      throw new ApiError(400, "Start two-factor setup again.", "MFA_SETUP_MISSING");
    }
    let secret: string;
    try {
      secret = decryptMfaSecret(user.mfaPendingSecretEncrypted);
    } catch {
      throw new ApiError(400, "Start two-factor setup again.", "MFA_SETUP_MISSING");
    }
    if (verifyTotp(secret, data.code) === null) {
      throw new ApiError(400, "That code is not valid. Check your authenticator app and try again.", "INVALID_MFA_CODE");
    }

    const backup = generateBackupCodes();
    await User.updateOne(
      { _id: auth.userId },
      {
        $set: {
          mfaEnabled: true,
          mfaSecretEncrypted: encryptMfaSecret(secret),
          mfaBackupCodeHashes: backup.hashes,
          mfaPendingSecretEncrypted: null,
        },
      },
    );
    await logSecurityEvent(auth.userId, "account.mfa_enabled", "Two-factor authentication was turned on.");
    return jsonOk({ ok: true, backupCodes: backup.plain });
  });
}
