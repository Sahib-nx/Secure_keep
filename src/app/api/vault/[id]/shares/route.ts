import type { NextRequest } from "next/server";
import type { Types } from "mongoose";
import { logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import {
  EncryptionKeyEnvelope,
  FamilyMember,
  SharedCredential,
  User,
  VaultEntry,
} from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { itemIdSchema, updateSharesSchema } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * Replaces the full share set for an owned credential.
 * The client has already generated a fresh content key, re-encrypted the item, and
 * wrapped the new key for each listed recipient. Removed recipients lose their envelope
 * and cannot decrypt future ciphertext.
 */
export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`share-write:${auth.userId}`, 120, 15 * 60 * 1000);
    const { id } = await context.params;
    const parsedId = itemIdSchema.safeParse(id);
    if (!parsedId.success) throw new ApiError(404, "Credential not found.", "NOT_FOUND");
    const data = await parseBody(req, updateSharesSchema);

    const entry = await VaultEntry.findOne({ _id: id, ownerId: auth.userId }).lean();
    if (!entry) throw new ApiError(404, "Credential not found.", "NOT_FOUND");

    const recipientIds = data.shares.map((s) => s.recipientId as unknown as Types.ObjectId);
    let familyId: Types.ObjectId | null = null;

    if (recipientIds.length > 0) {
      const membership = await FamilyMember.findOne({ userId: auth.userId }).lean();
      if (!membership) {
        throw new ApiError(400, "Create or join a family before sharing credentials.", "NO_FAMILY");
      }
      familyId = membership.familyId;
      if (data.shares.some((s) => s.recipientId === String(auth.userId))) {
        throw new ApiError(400, "You already own this credential.", "SELF_SHARE");
      }
      const members = await FamilyMember.find({ familyId, userId: { $in: recipientIds } })
        .select("userId")
        .lean();
      if (members.length !== recipientIds.length) {
        throw new ApiError(403, "You can only share with members of your family.", "NOT_FAMILY_MEMBER");
      }
      const recipients = await User.find({ _id: { $in: recipientIds } }).select("_id publicKeyJwk").lean();
      if (recipients.length !== recipientIds.length || recipients.some((r) => !r.publicKeyJwk)) {
        throw new ApiError(400, "One or more recipients are not ready to receive shares.", "RECIPIENT_INVALID");
      }
    }

    const existing = await SharedCredential.find({ vaultEntryId: id, ownerId: auth.userId }).lean();
    const existingIds = existing.map((s) => String(s._id));
    const keptIds = new Set<string>();

    // Write new ciphertext first. If later steps fail, access fails closed.
    await VaultEntry.updateOne(
      { _id: id, ownerId: auth.userId },
      { $set: { ciphertext: data.ciphertext, iv: data.iv, wrappedKey: data.wrappedKey } },
    );

    // Add or update recipient shares and envelopes.
    if (familyId) {
      for (const item of data.shares) {
        const recipientId = item.recipientId as unknown as Types.ObjectId;
        const credential = await SharedCredential.findOneAndUpdate(
          { vaultEntryId: id, recipientId },
          {
            $set: { ownerId: auth.userId, familyId },
            $setOnInsert: { vaultEntryId: id, recipientId },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        ).lean();
        if (!credential) throw new Error("Share write failed");
        keptIds.add(String(credential._id));
        await EncryptionKeyEnvelope.findOneAndUpdate(
          { sharedCredentialId: credential._id },
          {
            $set: {
              userId: recipientId,
              kind: "share",
              ownerId: auth.userId,
              recipientId,
              vaultEntryId: id,
              sharedCredentialId: credential._id,
              ciphertext: item.envelope.ciphertext,
              iv: item.envelope.iv,
              ephemeralPublicKey: {
                kty: item.envelope.ephemeralPublicKey.kty,
                crv: item.envelope.ephemeralPublicKey.crv,
                x: item.envelope.ephemeralPublicKey.x,
                y: item.envelope.ephemeralPublicKey.y,
              },
              salt: item.envelope.salt,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
      }
    }

    // Remove shares that are no longer selected (revoked recipients).
    const removedIds = existingIds.filter((sid) => !keptIds.has(sid)).map((sid) => sid as unknown as Types.ObjectId);
    if (removedIds.length > 0) {
      await EncryptionKeyEnvelope.deleteMany({ sharedCredentialId: { $in: removedIds } });
      await SharedCredential.deleteMany({ _id: { $in: removedIds } });
    }
    // Also remove any other shares for this entry that are not owned by the caller (defense in depth).
    const stale = await SharedCredential.find({
      vaultEntryId: id,
      _id: { $nin: Array.from(keptIds).map((sid) => sid as unknown as Types.ObjectId) },
    })
      .select("_id")
      .lean();
    if (stale.length > 0) {
      const staleIds = stale.map((s) => s._id);
      await EncryptionKeyEnvelope.deleteMany({ sharedCredentialId: { $in: staleIds } });
      await SharedCredential.deleteMany({ _id: { $in: staleIds } });
    }

    await logSecurityEvent(
      auth.userId,
      removedIds.length > 0 ? "sharing.revoked" : "sharing.updated",
      removedIds.length > 0
        ? `Updated sharing for a credential and revoked ${removedIds.length} recipient${removedIds.length === 1 ? "" : "s"}. The item key was rotated.`
        : `Shared a credential with ${data.shares.length} family member${data.shares.length === 1 ? "" : "s"}. The item key was rotated.`,
      { sharedWith: data.shares.length, revoked: removedIds.length },
    );

    return jsonOk({ ok: true, sharedWith: data.shares.map((s) => s.recipientId), revoked: removedIds.length });
  });
}
