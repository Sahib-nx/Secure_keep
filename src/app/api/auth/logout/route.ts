import type { NextRequest } from "next/server";
import { clearSessionCookie, getAuth, getSessionToken, hashToken, logSecurityEvent } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { SessionModel } from "@/lib/server/models";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await getAuth();
    const token = await getSessionToken();
    if (auth) {
      // Remove only this session. Other devices stay signed in.
      if (token) await SessionModel.deleteOne({ tokenHash: hashToken(token) });
      await logSecurityEvent(auth.userId, "auth.logout", "Signed out on this device.");
    }
    const res = jsonOk({ ok: true });
    clearSessionCookie(res);
    return res;
  });
}
