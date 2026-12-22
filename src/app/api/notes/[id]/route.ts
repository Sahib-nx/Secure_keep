import type { NextRequest } from "next/server";
import type { Types } from "mongoose";
import { logSecurityEvent, requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { noteDto } from "@/lib/server/dto";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { SecureNote } from "@/lib/server/models";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { itemIdSchema, updateNoteSchema } from "@/lib/validation";

export const runtime = "nodejs";

async function ownedNoteOr404(userId: Types.ObjectId, id: string) {
  const parsed = itemIdSchema.safeParse(id);
  if (!parsed.success) throw new ApiError(404, "Note not found.", "NOT_FOUND");
  const note = await SecureNote.findOne({ _id: parsed.data, ownerId: userId }).lean();
  if (!note) throw new ApiError(404, "Note not found.", "NOT_FOUND");
  return note;
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    const { id } = await context.params;
    const note = await ownedNoteOr404(auth.userId, id);
    return jsonOk({ note: noteDto(note) });
  });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`notes-write:${auth.userId}`, 600, 15 * 60 * 1000);
    const { id } = await context.params;
    await ownedNoteOr404(auth.userId, id);
    const data = await parseBody(req, updateNoteSchema);
    const updated = await SecureNote.findOneAndUpdate(
      { _id: id, ownerId: auth.userId },
      { $set: { ciphertext: data.ciphertext, iv: data.iv } },
      { new: true },
    ).lean();
    if (!updated) throw new ApiError(404, "Note not found.", "NOT_FOUND");
    return jsonOk({ note: noteDto(updated) });
  });
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();
    await enforceRateLimit(`notes-write:${auth.userId}`, 600, 15 * 60 * 1000);
    const { id } = await context.params;
    await ownedNoteOr404(auth.userId, id);
    await SecureNote.deleteOne({ _id: id, ownerId: auth.userId });
    await logSecurityEvent(auth.userId, "notes.deleted", "Deleted a secure note.");
    return jsonOk({ ok: true });
  });
}
