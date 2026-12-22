import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { SecurityEvent } from "@/lib/server/models";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? "30");
    const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(100, Math.floor(limitParam))) : 30;
    const events = await SecurityEvent.find({ userId: auth.userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return jsonOk({
      events: events.map((e) => ({
        id: String(e._id),
        type: e.type,
        message: e.message,
        createdAt: new Date(e.createdAt).toISOString(),
      })),
    });
  });
}
