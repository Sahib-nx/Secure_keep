import type { NextRequest } from "next/server";
import { logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { SessionModel } from "@/lib/server/models";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const result = await SessionModel.deleteMany({ userId: auth.userId, _id: { $ne: auth.sessionId } });
    await logSecurityEvent(auth.userId, "session.revoked_others", "Signed out all other devices.");
    return jsonOk({ ok: true, revokedCount: result.deletedCount ?? 0 });
  });
}
