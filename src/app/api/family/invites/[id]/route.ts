import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, objectId } from "@/lib/server/http";
import { FamilyInvitation, FamilyMember } from "@/lib/server/models";

export const runtime = "nodejs";

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const { id } = await context.params;
    const inviteId = objectId(id, "Invitation not found.");
    const membership = await FamilyMember.findOne({ userId: auth.userId }).lean();
    if (!membership || membership.role !== "owner") {
      throw new ApiError(403, "Only the family owner can revoke invitations.", "FORBIDDEN");
    }
    const result = await FamilyInvitation.deleteOne({ _id: inviteId, familyId: membership.familyId });
    if (result.deletedCount === 0) throw new ApiError(404, "Invitation not found.", "NOT_FOUND");
    return jsonOk({ ok: true });
  });
}
