import type { NextRequest } from "next/server";
import { hashToken, logSecurityEvent } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { ApiError, apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { User } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { verifyEmailSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    await enforceRateLimit(`verify:ip:${ip}`, RATE_LIMITS.verify.limit, RATE_LIMITS.verify.windowMs);
    const data = await parseBody(req, verifyEmailSchema);
    const user = await User.findOne({
      verificationTokenHash: hashToken(data.token),
      verificationExpiresAt: { $gt: new Date() },
    }).select("+verificationTokenHash +verificationExpiresAt");

    if (!user) {
      throw new ApiError(400, "This verification link is invalid or has expired. Request a new one from the sign-in page.", "INVALID_TOKEN");
    }

    user.emailVerified = true;
    user.verificationTokenHash = null;
    user.verificationExpiresAt = null;
    await user.save();
    await logSecurityEvent(user._id, "account.email_verified", "Email address verified.");
    return jsonOk({ ok: true, email: user.email });
  });
}
