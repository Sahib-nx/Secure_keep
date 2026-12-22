import type { NextRequest } from "next/server";
import { logSecurityEvent, requireAuth, verifyAuthSecret } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { User } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { consumeBackupCode, decryptMfaSecret, verifyTotp } from "@/lib/server/totp";
import { mfaDisableSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`mfa-disable:${auth.userId}`, 10, 15 * 60 * 1000);
    const data = await parseBody(req, mfaDisableSchema);
    const user = await User.findById(auth.userId)
      .select("+passwordHash +mfaSecretEncrypted +mfaBackupCodeHashes")
      .lean();
    if (!user) throw new ApiError(404, "Account not found.", "NOT_FOUND");
    if (!user.mfaEnabled) throw new ApiError(409, "Two-factor authentication is already off.", "MFA_NOT_ENABLED");
    if (!(await verifyAuthSecret(user.passwordHash, data.currentAuthSecret))) {
      throw new ApiError(401, "Your password is incorrect.", "INVALID_CURRENT_PASSWORD");
    }

    const code = data.code.trim();
    let valid = false;
    if (/^\d{6}$/.test(code) && user.mfaSecretEncrypted) {
      try {
        valid = verifyTotp(decryptMfaSecret(user.mfaSecretEncrypted), code) !== null;
      } catch {
        valid = false;
      }
    } else {
      valid = consumeBackupCode(user.mfaBackupCodeHashes ?? [], code) !== null;
    }
    if (!valid) throw new ApiError(400, "Enter a valid authenticator or backup code.", "INVALID_MFA_CODE");

    await User.updateOne(
      { _id: auth.userId },
      {
        $set: {
          mfaEnabled: false,
          mfaSecretEncrypted: null,
          mfaPendingSecretEncrypted: null,
          mfaBackupCodeHashes: [],
        },
      },
    );
    await logSecurityEvent(auth.userId, "account.mfa_disabled", "Two-factor authentication was turned off.");
    return jsonOk({ ok: true });
  });
}
