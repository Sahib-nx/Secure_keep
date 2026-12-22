import type { NextRequest } from "next/server";
import { fakeKdfForEmail } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { User } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { emailSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    await enforceRateLimit(`kdf:ip:${ip}`, RATE_LIMITS.kdf.limit, RATE_LIMITS.kdf.windowMs);
    const parsed = emailSchema.safeParse(req.nextUrl.searchParams.get("email") ?? "");
    if (!parsed.success) return jsonOk({ error: "Enter a valid email address." }, { status: 400 });
    const user = await User.findOne({ email: parsed.data }).select("kdf").lean();
    return jsonOk({ kdf: user?.kdf ?? fakeKdfForEmail(parsed.data) });
  });
}
