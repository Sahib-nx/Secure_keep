import type { NextRequest } from "next/server";
import { logSecurityEvent, requireAuth, revokeMemberShares } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk } from "@/lib/server/http";
import { FamilyMember } from "@/lib/server/models";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const membership = await FamilyMember.findOne({ userId: auth.userId }).lean();
    if (!membership) throw new ApiError(400, "You are not in a family group.", "NO_FAMILY");
    if (membership.role === "owner") {
      throw new ApiError(
        400,
        "As the family owner, you cannot leave. Delete your account to remove the family group.",
        "OWNER_CANNOT_LEAVE",
      );
    }
    const revoked = await revokeMemberShares(auth.userId, membership.familyId);
    await FamilyMember.deleteOne({ _id: membership._id });
    await logSecurityEvent(auth.userId, "family.left", `Left the family group. ${revoked} share${revoked === 1 ? "" : "s"} revoked.`);
    return jsonOk({ ok: true, revoked });
  });
}
