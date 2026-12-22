import type { NextRequest } from "next/server";
import { logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { Family, FamilyInvitation, FamilyMember, User } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import type { FamilyInfo, FamilyMemberInfo } from "@/lib/types";
import { createFamilySchema } from "@/lib/validation";

export const runtime = "nodejs";

const EMPTY_FAMILY: FamilyInfo = { family: null, role: null, members: [], invites: [] };

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const membership = await FamilyMember.findOne({ userId: auth.userId }).lean();
    if (!membership) return jsonOk(EMPTY_FAMILY);

    const family = await Family.findById(membership.familyId).lean();
    if (!family) {
      // Self-heal an orphaned membership record.
      await FamilyMember.deleteOne({ _id: membership._id });
      return jsonOk(EMPTY_FAMILY);
    }

    const memberRows = await FamilyMember.find({ familyId: family._id }).lean();
    const userIds = memberRows.map((m) => m.userId);
    const users = await User.find({ _id: { $in: userIds } }).select("name email publicKeyJwk").lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    const members: FamilyMemberInfo[] = memberRows
      .map((m) => {
        const u = userMap.get(String(m.userId));
        if (!u) return null;
        return {
          userId: String(m.userId),
          name: u.name,
          email: u.email,
          role: m.role,
          joinedAt: new Date(m.joinedAt).toISOString(),
          publicKeyJwk: u.publicKeyJwk,
        } satisfies FamilyMemberInfo;
      })
      .filter((m): m is FamilyMemberInfo => m !== null)
      .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "owner" ? -1 : 1));

    let invites: FamilyInfo["invites"] = [];
    if (membership.role === "owner") {
      const rows = await FamilyInvitation.find({
        familyId: family._id,
        usedAt: null,
        expiresAt: { $gt: new Date() },
      })
        .sort({ createdAt: -1 })
        .lean();
      invites = rows.map((i) => ({
        id: String(i._id),
        email: i.email,
        createdAt: new Date(i.createdAt).toISOString(),
        expiresAt: new Date(i.expiresAt).toISOString(),
      }));
    }

    const result: FamilyInfo = {
      family: {
        id: String(family._id),
        name: family.name,
        ownerId: String(family.ownerId),
        createdAt: new Date(family.createdAt).toISOString(),
      },
      role: membership.role,
      members,
      invites,
    };
    return jsonOk(result);
  });
}

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`family-create:${auth.userId}`, 5, 60 * 60 * 1000);
    const data = await parseBody(req, createFamilySchema);
    if (await FamilyMember.exists({ userId: auth.userId })) {
      throw new ApiError(409, "You are already in a family group.", "ALREADY_IN_FAMILY");
    }
    const family = await Family.create({ name: data.name, ownerId: auth.userId });
    try {
      await FamilyMember.create({ familyId: family._id, userId: auth.userId, role: "owner" });
    } catch (error) {
      await Family.deleteOne({ _id: family._id });
      if ((error as { code?: number }).code === 11000) {
        throw new ApiError(409, "You are already in a family group.", "ALREADY_IN_FAMILY");
      }
      throw error;
    }
    await logSecurityEvent(auth.userId, "family.created", `Created family group "${data.name}".`);
    return jsonOk({ familyId: String(family._id) }, { status: 201 });
  });
}
