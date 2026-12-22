import type { NextRequest } from "next/server";
import { clearSessionCookie, logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, objectId } from "@/lib/server/http";
import { SessionModel } from "@/lib/server/models";

export const runtime = "nodejs";

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const { id } = await context.params;
    const sessionId = objectId(id, "Session not found.");
    const session = await SessionModel.findOne({ _id: sessionId, userId: auth.userId }).lean();
    if (!session) throw new ApiError(404, "Session not found.", "NOT_FOUND");
    await SessionModel.deleteOne({ _id: session._id });
    const isCurrent = String(session._id) === String(auth.sessionId);
    if (!isCurrent) {
      await logSecurityEvent(auth.userId, "session.revoked", `Signed out session: ${session.deviceName}.`);
    }
    const res = jsonOk({ ok: true, currentRevoked: isCurrent });
    if (isCurrent) clearSessionCookie(res);
    return res;
  });
}
