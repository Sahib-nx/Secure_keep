import type { NextRequest } from "next/server";
import { getKeyEnvelopes, publicUser, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const envelopes = await getKeyEnvelopes(auth.userId);
    return jsonOk({ user: publicUser(auth.user), envelopes });
  });
}
