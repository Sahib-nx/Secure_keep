import type { NextRequest } from "next/server";
import { EMAIL_VERIFY_TTL_MS } from "@/lib/constants";
import { hashToken, newToken } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk, parseBody } from "@/lib/server/http";
import { getAppOrigin, getEmailMode, sendVerificationEmail } from "@/lib/server/mail";
import { User } from "@/lib/server/models";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/server/rate-limit";
import { resendVerificationSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const ip = req.headers.get("x-forwarded-for") ?? "local";
    await enforceRateLimit(`resend:ip:${ip}`, RATE_LIMITS.resend.limit * 4, RATE_LIMITS.resend.windowMs);
    const data = await parseBody(req, resendVerificationSchema);
    await enforceRateLimit(`resend:email:${data.email}`, RATE_LIMITS.resend.limit, RATE_LIMITS.resend.windowMs);
    const mode = getEmailMode();

    const user = await User.findOne({ email: data.email, emailVerified: false }).lean();
    let verificationUrl: string | undefined;
    if (user) {
      const token = newToken();
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            verificationTokenHash: hashToken(token),
            verificationExpiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
          },
        },
      );
      verificationUrl = `${getAppOrigin(req)}/verify-email?token=${token}`;
      if (mode !== "inline") await sendVerificationEmail(req, data.email, user.name, verificationUrl);
    }

    // Same response for unknown or already-verified emails to limit account enumeration.
    return jsonOk({
      ok: true,
      emailSent: mode !== "inline" && Boolean(user),
      ...(mode === "inline" && verificationUrl ? { verificationUrl } : {}),
    });
  });
}
