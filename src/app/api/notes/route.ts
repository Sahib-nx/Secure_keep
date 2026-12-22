import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { noteDto } from "@/lib/server/dto";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { SecureNote } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { createNoteSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const notes = await SecureNote.find({ ownerId: auth.userId }).sort({ updatedAt: -1 }).lean();
    return jsonOk({ notes: notes.map(noteDto) });
  });
}

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`notes-write:${auth.userId}`, 600, 15 * 60 * 1000);
    const data = await parseBody(req, createNoteSchema);
    if (await SecureNote.exists({ _id: data.id })) {
      throw new ApiError(409, "A note with this id already exists.", "DUPLICATE_ID");
    }
    try {
      const note = await SecureNote.create({
        _id: data.id,
        ownerId: auth.userId,
        ciphertext: data.ciphertext,
        iv: data.iv,
        wrappedKey: data.wrappedKey,
      });
      return jsonOk({ note: noteDto(note.toObject()) }, { status: 201 });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ApiError(409, "A note with this id already exists.", "DUPLICATE_ID");
      }
      throw error;
    }
  });
}
