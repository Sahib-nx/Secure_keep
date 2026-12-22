import type { NextRequest } from "next/server";
import { SESSION_IDLE_MS } from "@/lib/constants";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { SessionModel } from "@/lib/server/models";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const now = new Date();
    const sessions = await SessionModel.find({
      userId: auth.userId,
      expiresAt: { $gt: now },
      lastSeenAt: { $gt: new Date(now.getTime() - SESSION_IDLE_MS) },
    })
      .sort({ lastSeenAt: -1 })
      .lean();

    return jsonOk({
      sessions: sessions.map((s) => ({
        id: String(s._id),
        deviceName: s.deviceName,
        userAgent: s.userAgent,
        createdAt: new Date(s.createdAt).toISOString(),
        lastSeenAt: new Date(s.lastSeenAt).toISOString(),
        expiresAt: new Date(s.expiresAt).toISOString(),
        current: String(s._id) === String(auth.sessionId),
      })),
    });
  });
}
