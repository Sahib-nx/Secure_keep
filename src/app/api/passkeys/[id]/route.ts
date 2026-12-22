import type { NextRequest } from "next/server";
import { logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, objectId } from "@/lib/server/http";
import { PasskeyCredential } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

/** Removes one of the caller's passkeys. Another user's passkey id returns 404. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(
      `passkey:delete:${auth.userId}`,
      RATE_LIMITS.passkeyDelete.limit,
      RATE_LIMITS.passkeyDelete.windowMs,
    );
    const { id } = await params;
    const passkeyId = objectId(id, "Passkey not found.");

    const passkey = await PasskeyCredential.findOneAndDelete({ _id: passkeyId, userId: auth.userId }).lean();
    if (!passkey) throw new ApiError(404, "Passkey not found.", "NOT_FOUND");

    await logSecurityEvent(auth.userId, "passkey.removed", `Passkey removed: ${passkey.deviceName}.`);
    return jsonOk({ ok: true });
  });
}
