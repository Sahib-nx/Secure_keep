import type { NextRequest } from "next/server";
import type { Types } from "mongoose";
import { logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { vaultEntryDto } from "@/lib/server/dto";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { EncryptionKeyEnvelope, SharedCredential, VaultEntry } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { itemIdSchema, updateVaultSchema } from "@/lib/validation";

export const runtime = "nodejs";

async function ownedEntryOr404(userId: Types.ObjectId, id: string) {
  const parsed = itemIdSchema.safeParse(id);
  if (!parsed.success) throw new ApiError(404, "Credential not found.", "NOT_FOUND");
  const entry = await VaultEntry.findOne({ _id: parsed.data, ownerId: userId }).lean();
  if (!entry) throw new ApiError(404, "Credential not found.", "NOT_FOUND");
  return entry;
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const { id } = await context.params;
    const entry = await ownedEntryOr404(auth.userId, id);
    return jsonOk({ entry: vaultEntryDto(entry) });
  });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`vault-write:${auth.userId}`, 600, 15 * 60 * 1000);
    const { id } = await context.params;
    await ownedEntryOr404(auth.userId, id);
    const data = await parseBody(req, updateVaultSchema);
    const updated = await VaultEntry.findOneAndUpdate(
      { _id: id, ownerId: auth.userId },
      { $set: { ciphertext: data.ciphertext, iv: data.iv } },
      { new: true },
    ).lean();
    if (!updated) throw new ApiError(404, "Credential not found.", "NOT_FOUND");
    return jsonOk({ entry: vaultEntryDto(updated) });
  });
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`vault-write:${auth.userId}`, 600, 15 * 60 * 1000);
    const { id } = await context.params;
    await ownedEntryOr404(auth.userId, id);
    const shares = await SharedCredential.find({ vaultEntryId: id }).select("_id").lean();
    const shareIds = shares.map((s) => s._id);
    if (shareIds.length > 0) {
      await EncryptionKeyEnvelope.deleteMany({ sharedCredentialId: { $in: shareIds } });
      await SharedCredential.deleteMany({ _id: { $in: shareIds } });
    }
    await VaultEntry.deleteOne({ _id: id, ownerId: auth.userId });
    await logSecurityEvent(
      auth.userId,
      "vault.item_deleted",
      shareIds.length > 0
        ? `Deleted a credential and revoked ${shareIds.length} share${shareIds.length === 1 ? "" : "s"}.`
        : "Deleted a credential.",
    );
    return jsonOk({ ok: true });
  });
}
