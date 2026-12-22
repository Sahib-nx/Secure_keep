import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import * as argon2 from "argon2";
import type { Types } from "mongoose";
import { SESSION_ABSOLUTE_MS, SESSION_COOKIE, SESSION_IDLE_MS } from "@/lib/constants";
import type { KeyEnvelopes, PublicUser } from "@/lib/types";
import { ApiError } from "./http";
import {
  EncryptionKeyEnvelope,
  SecurityEvent,
  SessionModel,
  SharedCredential,
  User,
  type UserRecord,
} from "./models";

const ARGON2_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export async function hashAuthSecret(authSecret: string): Promise<string> {
  return argon2.hash(authSecret, ARGON2_OPTIONS);
}

export async function verifyAuthSecret(hash: string, authSecret: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, authSecret);
  } catch {
    return false;
  }
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function deriveHmac(scope: string, value: string): string {
  const secret = process.env.APP_SECRET;
  if (!secret) throw new Error("APP_SECRET is not configured");
  return createHmac("sha256", `${scope}:${secret}`).update(value).digest("hex");
}

function hashIp(ip: string): string {
  if (!process.env.APP_SECRET) return createHash("sha256").update(ip).digest("hex");
  return deriveHmac("ip", ip);
}

/** Deterministic pseudo-KDF parameters for unknown emails, so login timing does not reveal accounts. */
export function fakeKdfForEmail(email: string): { salt: string; memoryKiB: number; iterations: number; parallelism: number } {
  const secret = process.env.APP_SECRET ?? "hearth-local-development-secret";
  const digest = createHmac("sha256", secret).update(`fake-kdf:${email}`).digest();
  return { salt: digest.subarray(0, 16).toString("base64"), memoryKiB: 65536, iterations: 3, parallelism: 1 };
}

export function fakeRecoveryEnvelopeForEmail(email: string): { ciphertext: string; iv: string } {
  return {
    ciphertext: fakeKdfForEmail(`recovery-ct:${email}`).salt + fakeKdfForEmail(`recovery-ct2:${email}`).salt + "AAAA",
    iv: fakeKdfForEmail(`recovery-iv:${email}`).salt.slice(0, 16),
  };
}

export function extractIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64) || "unknown";
  return req.headers.get("x-real-ip")?.trim().slice(0, 64) || "unknown";
}

export function describeDevice(req: NextRequest, explicitName?: string): string {
  if (explicitName && explicitName.trim()) return explicitName.trim().slice(0, 80);
  const ua = req.headers.get("user-agent") ?? "";
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\//i.test(ua)) browser = "Opera";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua)) browser = "Safari";
  let os = "Unknown device";
  if (/iPhone/i.test(ua)) os = "iPhone";
  else if (/iPad/i.test(ua)) os = "iPad";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Linux/i.test(ua)) os = "Linux";
  return `${browser} on ${os}`;
}

export async function createSession(
  userId: Types.ObjectId,
  req: NextRequest,
  deviceName?: string,
): Promise<{ token: string; sessionId: Types.ObjectId }> {
  const token = newToken();
  const now = new Date();
  const session = await SessionModel.create({
    userId,
    tokenHash: hashToken(token),
    deviceName: describeDevice(req, deviceName),
    userAgent: (req.headers.get("user-agent") ?? "Unknown").slice(0, 300),
    ipHash: hashIp(extractIp(req)),
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_MS),
  });
  return { token, sessionId: session._id };
}

export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_ABSOLUTE_MS / 1000),
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export type AuthContext = {
  userId: Types.ObjectId;
  sessionId: Types.ObjectId;
  user: UserRecord;
  token: string;
};

/**
 * Resolves the caller from the session cookie. The user id always comes from the
 * server-side session record, never from a request body or query parameter.
 */
export async function getAuth(): Promise<AuthContext | null> {
  const token = await getSessionToken();
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = await SessionModel.findOne({ tokenHash }).lean();
  if (!session) return null;

  const now = new Date();
  if (session.expiresAt.getTime() <= now.getTime() || session.lastSeenAt.getTime() + SESSION_IDLE_MS <= now.getTime()) {
    await SessionModel.deleteOne({ _id: session._id });
    return null;
  }
  if (now.getTime() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    await SessionModel.updateOne({ _id: session._id }, { $set: { lastSeenAt: now } });
  }
  const user = await User.findById(session.userId).lean();
  if (!user) {
    await SessionModel.deleteOne({ _id: session._id });
    return null;
  }
  return { userId: user._id, sessionId: session._id, user, token };
}

export async function requireAuth(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) throw new ApiError(401, "Your session has ended. Please sign in again.", "UNAUTHENTICATED");
  return auth;
}

export function publicUser(user: UserRecord): PublicUser {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    mfaEnabled: user.mfaEnabled,
    createdAt: new Date(user.createdAt).toISOString(),
  };
}

export async function getKeyEnvelopes(userId: Types.ObjectId): Promise<KeyEnvelopes> {
  const envelopes = await EncryptionKeyEnvelope.find({
    userId,
    kind: { $in: ["vault", "identity"] },
  }).lean();
  const vault = envelopes.find((e) => e.kind === "vault");
  const identity = envelopes.find((e) => e.kind === "identity");
  if (!vault || !identity) throw new ApiError(500, "Your key envelopes are missing. Contact support.", "KEYS_MISSING");
  return {
    vault: { ciphertext: vault.ciphertext, iv: vault.iv },
    identity: { ciphertext: identity.ciphertext, iv: identity.iv },
  };
}

export async function logSecurityEvent(
  userId: Types.ObjectId,
  type: string,
  message: string,
  meta: Record<string, unknown> = {},
): Promise<void> {
  try {
    await SecurityEvent.create({ userId, type, message: message.slice(0, 240), meta });
  } catch (error) {
    console.error("[events] failed to write security event", error instanceof Error ? error.name : "UnknownError");
  }
}

/** Deletes shares and their key envelopes for a user leaving or being removed from a family. */
export async function revokeMemberShares(userId: Types.ObjectId, familyId: Types.ObjectId): Promise<number> {
  const shares = await SharedCredential.find({
    familyId,
    $or: [{ ownerId: userId }, { recipientId: userId }],
  })
    .select("_id")
    .lean();
  const ids = shares.map((s) => s._id);
  if (ids.length === 0) return 0;
  await EncryptionKeyEnvelope.deleteMany({ sharedCredentialId: { $in: ids } });
  await SharedCredential.deleteMany({ _id: { $in: ids } });
  return ids.length;
}
