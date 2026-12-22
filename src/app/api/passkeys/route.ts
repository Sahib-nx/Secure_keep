import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { PasskeyCredential } from "@/lib/server/models";
import { passkeyInfo } from "@/lib/server/webauthn";

export const runtime = "nodejs";

/** Lists the caller's own registered passkeys. User id always comes from the session. */
export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const passkeys = await PasskeyCredential.find({ userId: auth.userId }).sort({ createdAt: -1 }).lean();
    return jsonOk({ passkeys: passkeys.map(passkeyInfo) });
  });
}
