import type { NextRequest } from "next/server";
import { INVITE_TTL_MS } from "@/lib/constants";
import { hashToken, logSecurityEvent, newToken, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { getAppOrigin, sendFamilyInviteEmail } from "@/lib/server/mail";
import { Family, FamilyInvitation, FamilyMember } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { familyInviteSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`invite:${auth.userId}`, RATE_LIMITS.invite.limit, RATE_LIMITS.invite.windowMs);
    const data = await parseBody(req, familyInviteSchema);
    const membership = await FamilyMember.findOne({ userId: auth.userId }).lean();
    if (!membership) throw new ApiError(400, "Create a family group first.", "NO_FAMILY");
    if (membership.role !== "owner") {
      throw new ApiError(403, "Only the family owner can invite members.", "FORBIDDEN");
    }
    const family = await Family.findById(membership.familyId).lean();
    if (!family) throw new ApiError(400, "Create a family group first.", "NO_FAMILY");

    const token = newToken();
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    const invite = await FamilyInvitation.create({
      familyId: family._id,
      tokenHash: hashToken(token),
      email: data.email ?? "",
      createdBy: auth.userId,
      expiresAt,
    });
    const inviteUrl = `${getAppOrigin(req)}/app/family/join?token=${token}`;
    let emailSent = false;
    if (data.email) {
      emailSent = await sendFamilyInviteEmail(data.email, auth.user.name, family.name, inviteUrl);
    }
    await logSecurityEvent(auth.userId, "family.invite_created", "Created a family invitation link.");
    return jsonOk(
      {
        id: String(invite._id),
        inviteUrl,
        expiresAt: expiresAt.toISOString(),
        email: data.email ?? "",
        emailSent,
      },
      { status: 201 },
    );
  });
}
