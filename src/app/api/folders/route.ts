import type { NextRequest } from "next/server";
import { MAX_FOLDERS_PER_USER } from "@/lib/constants";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { folderDto } from "@/lib/server/dto";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { Folder } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { createFolderSchema } from "@/lib/validation";

export const runtime = "nodejs";

/** Lists the signed-in user's folders. Folder names stay encrypted on the server. */
export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const folders = await Folder.find({ ownerId: auth.userId }).sort({ createdAt: 1 }).lean();
    return jsonOk({ folders: folders.map(folderDto) });
  });
}

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(
      `folder-write:${auth.userId}`,
      RATE_LIMITS.folderWrite.limit,
      RATE_LIMITS.folderWrite.windowMs,
    );
    const data = await parseBody(req, createFolderSchema);

    const count = await Folder.countDocuments({ ownerId: auth.userId });
    if (count >= MAX_FOLDERS_PER_USER) {
      throw new ApiError(409, `You can have up to ${MAX_FOLDERS_PER_USER} folders.`, "FOLDER_LIMIT");
    }

    // A folder id is globally unique. A collision with any existing folder is rejected.
    const exists = await Folder.exists({ _id: data.id });
    if (exists) throw new ApiError(409, "A folder with this id already exists.", "DUPLICATE_ID");
    try {
      const folder = await Folder.create({
        _id: data.id,
        ownerId: auth.userId,
        ciphertext: data.ciphertext,
        iv: data.iv,
      });
      return jsonOk({ folder: folderDto(folder.toObject()) }, { status: 201 });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ApiError(409, "A folder with this id already exists.", "DUPLICATE_ID");
      }
      throw error;
    }
  });
}
