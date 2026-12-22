import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { vaultEntryDto } from "@/lib/server/dto";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { VaultEntry } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { createVaultSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const entries = await VaultEntry.find({ ownerId: auth.userId }).sort({ updatedAt: -1 }).lean();
    return jsonOk({ entries: entries.map(vaultEntryDto) });
  });
}

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`vault-write:${auth.userId}`, 600, 15 * 60 * 1000);
    const data = await parseBody(req, createVaultSchema);
    const exists = await VaultEntry.exists({ _id: data.id });
    if (exists) throw new ApiError(409, "An item with this id already exists.", "DUPLICATE_ID");
    try {
      const entry = await VaultEntry.create({
        _id: data.id,
        ownerId: auth.userId,
        ciphertext: data.ciphertext,
        iv: data.iv,
        wrappedKey: data.wrappedKey,
      });
      return jsonOk({ entry: vaultEntryDto(entry.toObject()) }, { status: 201 });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ApiError(409, "An item with this id already exists.", "DUPLICATE_ID");
      }
      throw error;
    }
  });
}
