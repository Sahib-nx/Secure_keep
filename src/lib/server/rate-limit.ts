import { ApiError } from "./http";
import { RateLimit } from "./models";

/**
 * Fixed-window rate limit backed by MongoDB. A key gets its own bucket per window,
 * so an expired bucket never blocks a new window. TTL removes old buckets.
 */
export async function enforceRateLimit(key: string, limit: number, windowMs: number): Promise<void> {
  const now = Date.now();
  const bucket = Math.floor(now / windowMs);
  const bucketKey = `${key}:${bucket}`;
  const windowEnd = (bucket + 1) * windowMs;
  const expiresAt = new Date(windowEnd + 60_000);

  let doc: { count: number } | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      doc = await RateLimit.findOneAndUpdate(
        { bucketKey },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
        { upsert: true, new: true, lean: true },
      );
      break;
    } catch (error) {
      const code = (error as { code?: number }).code;
      if (code !== 11000 || attempt === 1) throw error;
    }
  }
  if (doc && doc.count > limit) {
    const retryAfter = Math.max(1, Math.ceil((windowEnd - now) / 1000));
    throw new ApiError(429, "Too many attempts. Please wait and try again.", "RATE_LIMITED", {
      "Retry-After": String(retryAfter),
    });
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64) || "unknown";
  return req.headers.get("x-real-ip")?.trim().slice(0, 64) || "unknown";
}

export const RATE_LIMITS = {
  register: { limit: 10, windowMs: 60 * 60 * 1000 },
  kdf: { limit: 80, windowMs: 15 * 60 * 1000 },
  recoveryEnvelope: { limit: 30, windowMs: 15 * 60 * 1000 },
  loginIp: { limit: 25, windowMs: 15 * 60 * 1000 },
  loginEmail: { limit: 10, windowMs: 15 * 60 * 1000 },
  mfa: { limit: 12, windowMs: 15 * 60 * 1000 },
  recoverIp: { limit: 15, windowMs: 60 * 60 * 1000 },
  recoverEmail: { limit: 6, windowMs: 60 * 60 * 1000 },
  resend: { limit: 4, windowMs: 15 * 60 * 1000 },
  verify: { limit: 30, windowMs: 15 * 60 * 1000 },
  familyJoin: { limit: 15, windowMs: 15 * 60 * 1000 },
  invite: { limit: 20, windowMs: 60 * 60 * 1000 },
  passkeyOptions: { limit: 40, windowMs: 15 * 60 * 1000 },
  passkeyVerify: { limit: 30, windowMs: 15 * 60 * 1000 },
  passkeyDelete: { limit: 20, windowMs: 15 * 60 * 1000 },
  folderWrite: { limit: 300, windowMs: 15 * 60 * 1000 },
} as const;
