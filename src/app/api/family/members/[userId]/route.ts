import type { NextRequest } from "next/server";
import { logSecurityEvent, requireAuth, revokeMemberShares } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, objectId } from "@/lib/server/http";
import { FamilyMember } from "@/lib/server/models";

export const runtime = "nodejs";

export async function DELETE(req: NextRequest, context: { params: Promise<{ userId: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const { userId: rawTarget } = await context.params;
    const targetId = objectId(rawTarget, "Member not found.");
    const caller = await FamilyMember.findOne({ userId: auth.userId }).lean();
    if (!caller || caller.role !== "owner") {
      throw new ApiError(403, "Only the family owner can remove members.", "FORBIDDEN");
    }
    if (String(targetId) === String(auth.userId)) {
      throw new ApiError(400, "The owner cannot remove themselves.", "INVALID_TARGET");
    }
    const target = await FamilyMember.findOne({ userId: targetId, familyId: caller.familyId }).lean();
    if (!target) throw new ApiError(404, "Member not found.", "NOT_FOUND");
    if (target.role === "owner") throw new ApiError(400, "The owner cannot be removed.", "INVALID_TARGET");

    const revoked = await revokeMemberShares(target.userId, caller.familyId);
    await FamilyMember.deleteOne({ _id: target._id });
    await logSecurityEvent(
      auth.userId,
      "family.member_removed",
      `Removed a member from the family group. ${revoked} share${revoked === 1 ? "" : "s"} revoked.`,
    );
    return jsonOk({ ok: true, revoked });
  });
}
