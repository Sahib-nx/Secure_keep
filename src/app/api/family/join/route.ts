import type { NextRequest } from "next/server";
import { hashToken, logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { Family, FamilyInvitation, FamilyMember } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { joinFamilySchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`family-join:${auth.userId}`, RATE_LIMITS.familyJoin.limit, RATE_LIMITS.familyJoin.windowMs);
    const data = await parseBody(req, joinFamilySchema);
    if (await FamilyMember.exists({ userId: auth.userId })) {
      throw new ApiError(409, "You are already in a family group. Leave it before joining another.", "ALREADY_IN_FAMILY");
    }
    const now = new Date();
    const invitation = await FamilyInvitation.findOne({
      tokenHash: hashToken(data.token),
      expiresAt: { $gt: now },
      usedAt: null,
    }).lean();
    if (!invitation) {
      throw new ApiError(400, "This invitation is invalid, used, or expired. Ask the family owner for a new link.", "INVITE_INVALID");
    }
    const family = await Family.findById(invitation.familyId).lean();
    if (!family) throw new ApiError(400, "This family group no longer exists.", "INVITE_INVALID");

    try {
      await FamilyMember.create({ familyId: family._id, userId: auth.userId, role: "member" });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ApiError(409, "You are already in a family group.", "ALREADY_IN_FAMILY");
      }
      throw error;
    }
    const consumed = await FamilyInvitation.findOneAndUpdate(
      { _id: invitation._id, usedAt: null },
      { $set: { usedAt: new Date(), usedBy: auth.userId } },
      { new: true },
    ).lean();
    if (!consumed) {
      await FamilyMember.deleteOne({ userId: auth.userId, familyId: family._id });
      throw new ApiError(400, "This invitation has already been used.", "INVITE_INVALID");
    }
    await logSecurityEvent(auth.userId, "family.joined", `Joined family group "${family.name}".`);
    return jsonOk({ familyId: String(family._id), familyName: family.name });
  });
}
