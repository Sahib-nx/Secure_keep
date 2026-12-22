import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import {
  EncryptionKeyEnvelope,
  FamilyMember,
  SharedCredential,
  User,
  VaultEntry,
} from "@/lib/server/models";
import type { ShareEnvelope, SharedWithMeDTO } from "@/lib/types";

export const runtime = "nodejs";

/**
 * Returns ciphertext plus the caller's own key envelope. The server never sees a
 * content key. Shares are only returned while the recipient and owner are still
 * members of the same family.
 */
export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const membership = await FamilyMember.findOne({ userId: auth.userId }).lean();
    if (!membership) return jsonOk({ shares: [] satisfies SharedWithMeDTO[] });

    const shares = await SharedCredential.find({
      recipientId: auth.userId,
      familyId: membership.familyId,
    })
      .sort({ createdAt: -1 })
      .lean();
    if (shares.length === 0) return jsonOk({ shares: [] satisfies SharedWithMeDTO[] });

    const entryIds = Array.from(new Set(shares.map((s) => s.vaultEntryId)));
    const entries = await VaultEntry.find({ _id: { $in: entryIds } }).lean();
    const entryMap = new Map(entries.map((e) => [e._id, e]));

    const ownerIds = Array.from(new Set(shares.map((s) => String(s.ownerId))));
    const [owners, ownerMemberships] = await Promise.all([
      User.find({ _id: { $in: ownerIds } }).select("name").lean(),
      FamilyMember.find({ familyId: membership.familyId, userId: { $in: ownerIds } })
        .select("userId")
        .lean(),
    ]);
    const ownerMap = new Map(owners.map((u) => [String(u._id), u]));
    const ownerMemberSet = new Set(ownerMemberships.map((m) => String(m.userId)));

    const envelopes = await EncryptionKeyEnvelope.find({
      sharedCredentialId: { $in: shares.map((s) => s._id) },
      kind: "share",
    }).lean();
    const envelopeMap = new Map(envelopes.map((e) => [String(e.sharedCredentialId), e]));

    const result: SharedWithMeDTO[] = [];
    for (const share of shares) {
      const entry = entryMap.get(share.vaultEntryId);
      const owner = ownerMap.get(String(share.ownerId));
      const envelope = envelopeMap.get(String(share._id));
      if (!entry || !owner || !envelope) continue;
      if (!ownerMemberSet.has(String(share.ownerId))) continue;
      if (!envelope.ephemeralPublicKey || !envelope.salt) continue;
      const shareEnvelope: ShareEnvelope = {
        ephemeralPublicKey: envelope.ephemeralPublicKey,
        salt: envelope.salt,
        iv: envelope.iv,
        ciphertext: envelope.ciphertext,
      };
      result.push({
        shareId: String(share._id),
        entryId: share.vaultEntryId,
        owner: { id: String(owner._id), name: owner.name },
        ciphertext: entry.ciphertext,
        iv: entry.iv,
        envelope: shareEnvelope,
        sharedAt: new Date(share.createdAt).toISOString(),
        updatedAt: new Date(entry.updatedAt).toISOString(),
      });
    }
    return jsonOk({ shares: result });
  });
}
