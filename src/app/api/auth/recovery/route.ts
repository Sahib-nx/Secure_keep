import type { NextRequest } from "next/server";
import { fakeRecoveryEnvelopeForEmail } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { EncryptionKeyEnvelope, User } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { emailSchema } from "@/lib/validation";

export const runtime = "nodejs";

/** Returns the encrypted recovery bundle. It is useless without the recovery code. */
export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    await enforceRateLimit(`recovery-env:ip:${ip}`, RATE_LIMITS.recoveryEnvelope.limit, RATE_LIMITS.recoveryEnvelope.windowMs);
    const parsed = emailSchema.safeParse(req.nextUrl.searchParams.get("email") ?? "");
    if (!parsed.success) return jsonOk({ error: "Enter a valid email address." }, { status: 400 });
    const user = await User.findOne({ email: parsed.data }).select("_id").lean();
    if (!user) return jsonOk({ wrappedRecoveryBundle: fakeRecoveryEnvelopeForEmail(parsed.data) });
    const envelope = await EncryptionKeyEnvelope.findOne({ userId: user._id, kind: "recovery" }).lean();
    if (!envelope) return jsonOk({ wrappedRecoveryBundle: fakeRecoveryEnvelopeForEmail(parsed.data) });
    return jsonOk({ wrappedRecoveryBundle: { ciphertext: envelope.ciphertext, iv: envelope.iv } });
  });
}
