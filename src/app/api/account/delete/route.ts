import type { NextRequest } from "next/server";
import { clearSessionCookie, logSecurityEvent, requireAuth, verifyAuthSecret } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import {
  EncryptionKeyEnvelope,
  Family,
  FamilyInvitation,
  FamilyMember,
  MfaChallenge,
  PasskeyCredential,
  SecureNote,
  SecurityEvent,
  SessionModel,
  SharedCredential,
  User,
  VaultEntry,
  WebAuthnChallenge,
} from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { deleteAccountSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function DELETE(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const userId = auth.userId;
    await enforceRateLimit(`delete-account:${userId}`, 5, 60 * 60 * 1000);
    const data = await parseBody(req, deleteAccountSchema);
    const user = await User.findById(userId).select("+passwordHash").lean();
    if (!user) throw new ApiError(404, "Account not found.", "NOT_FOUND");
    if (!(await verifyAuthSecret(user.passwordHash, data.currentAuthSecret))) {
      throw new ApiError(401, "Your password is incorrect.", "INVALID_CURRENT_PASSWORD");
    }

    const memberships = await FamilyMember.find({ userId }).lean();
    const ownedFamilyIds = memberships.filter((m) => m.role === "owner").map((m) => m.familyId);
    const otherFamilyIds = memberships.filter((m) => m.role !== "owner").map((m) => m.familyId);
    const ownedEntries = await VaultEntry.find({ ownerId: userId }).select("_id").lean();
    const ownedEntryIds = ownedEntries.map((e) => e._id);

    const shareIdSet = new Set<string>();
    const addShareIds = async (filter: Record<string, unknown>) => {
      const shares = await SharedCredential.find(filter).select("_id").lean();
      for (const s of shares) shareIdSet.add(String(s._id));
    };
    if (ownedFamilyIds.length > 0) await addShareIds({ familyId: { $in: ownedFamilyIds } });
    if (otherFamilyIds.length > 0) await addShareIds({ familyId: { $in: otherFamilyIds }, $or: [{ ownerId: userId }, { recipientId: userId }] });
    if (ownedEntryIds.length > 0) await addShareIds({ vaultEntryId: { $in: ownedEntryIds } });
    await addShareIds({ ownerId: userId });
    await addShareIds({ recipientId: userId });

    const shareIds = Array.from(shareIdSet);
    if (shareIds.length > 0) {
      await EncryptionKeyEnvelope.deleteMany({ sharedCredentialId: { $in: shareIds } });
      await SharedCredential.deleteMany({ _id: { $in: shareIds } });
    }
    // Remove every envelope owned by, addressed to, or created for this account.
    await EncryptionKeyEnvelope.deleteMany({
      $or: [{ userId }, { ownerId: userId }, { recipientId: userId }],
    });

    for (const familyId of ownedFamilyIds) {
      await FamilyMember.deleteMany({ familyId });
      await FamilyInvitation.deleteMany({ familyId });
      await Family.deleteOne({ _id: familyId });
    }
    await FamilyMember.deleteMany({ userId });
    await VaultEntry.deleteMany({ ownerId: userId });
    await SecureNote.deleteMany({ ownerId: userId });
    await SessionModel.deleteMany({ userId });
    await MfaChallenge.deleteMany({ userId });
    await PasskeyCredential.deleteMany({ userId });
    await WebAuthnChallenge.deleteMany({ userId });
    await SecurityEvent.deleteMany({ userId });
    await User.deleteOne({ _id: userId });

    const res = jsonOk({ ok: true });
    clearSessionCookie(res);
    return res;
  });
}
