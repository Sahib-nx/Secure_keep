import type { NextRequest, NextResponse } from "next/server";
import type { Types } from "mongoose";
import { logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { folderDto } from "@/lib/server/dto";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { Folder } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { itemIdSchema, updateFolderSchema } from "@/lib/validation";

export const runtime = "nodejs";

/** Finds a folder only if it belongs to the caller. Other users' ids return 404. */
async function ownedFolderOr404(userId: Types.ObjectId, id: string) {
  const parsed = itemIdSchema.safeParse(id);
  if (!parsed.success) throw new ApiError(404, "Folder not found.", "NOT_FOUND");
  const folder = await Folder.findOne({ _id: parsed.data, ownerId: userId }).lean();
  if (!folder) throw new ApiError(404, "Folder not found.", "NOT_FOUND");
  return folder;
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(
      `folder-write:${auth.userId}`,
      RATE_LIMITS.folderWrite.limit,
      RATE_LIMITS.folderWrite.windowMs,
    );
    const { id } = await context.params;
    await ownedFolderOr404(auth.userId, id);
    const data = await parseBody(req, updateFolderSchema);
    const updated = await Folder.findOneAndUpdate(
      { _id: id, ownerId: auth.userId },
      { $set: { ciphertext: data.ciphertext, iv: data.iv } },
      { new: true },
    ).lean();
    if (!updated) throw new ApiError(404, "Folder not found.", "NOT_FOUND");
    return jsonOk({ folder: folderDto(updated) });
  });
}

/**
 * Deletes only the folder record. Credentials are separate encrypted records and are
 * never deleted here. The browser then clears the folder id from affected credentials,
 * and any credential whose folder is missing is shown as Uncategorized.
 */
export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(
      `folder-write:${auth.userId}`,
      RATE_LIMITS.folderWrite.limit,
      RATE_LIMITS.folderWrite.windowMs,
    );
    const { id } = await context.params;
    await ownedFolderOr404(auth.userId, id);
    await Folder.deleteOne({ _id: id, ownerId: auth.userId });
    await logSecurityEvent(auth.userId, "vault.folder_deleted", "Deleted a folder. Credentials were kept.");
    return jsonOk({ ok: true }) as NextResponse;
  });
}
