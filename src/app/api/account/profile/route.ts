import type { NextRequest } from "next/server";
import { logSecurityEvent, publicUser, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { User } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { updateProfileSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function PATCH(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`profile:${auth.userId}`, 30, 15 * 60 * 1000);
    const data = await parseBody(req, updateProfileSchema);
    const updated = await User.findByIdAndUpdate(auth.userId, { $set: { name: data.name } }, { new: true }).lean();
    if (!updated) throw new ApiError(404, "Account not found.", "NOT_FOUND");
    await logSecurityEvent(auth.userId, "account.profile_updated", "Profile name updated.");
    return jsonOk({ user: publicUser(updated) });
  });
}
