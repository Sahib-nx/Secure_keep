import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk } from "@/lib/server/http";
import { User } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { encryptMfaSecret, generateTotpSecret, otpauthUrl } from "@/lib/server/totp";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`mfa-setup:${auth.userId}`, 10, 15 * 60 * 1000);
    if (auth.user.mfaEnabled) throw new ApiError(409, "Two-factor authentication is already on.", "MFA_ALREADY_ENABLED");
    const secret = generateTotpSecret();
    await User.updateOne(
      { _id: auth.userId },
      { $set: { mfaPendingSecretEncrypted: encryptMfaSecret(secret) } },
    );
    return jsonOk({ secret, otpauthUrl: otpauthUrl(auth.user.email, secret) });
  });
}
