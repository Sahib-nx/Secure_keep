import type { NextRequest } from "next/server";
import { ApiError } from "./http";
import { publicOrigin } from "./origin";
import { WebAuthnChallenge, type PasskeyCredentialRecord } from "./models";
import type { PasskeyInfo } from "@/lib/types";

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;

/**
 * RP ID and expected origin for WebAuthn. Production requires APP_URL: we never
 * derive the RP ID or origin from the Host header in production. Development
 * may fall back to the request host so localhost works without configuration.
 */
export function getWebAuthnConfig(req: NextRequest): { origin: string; rpID: string } {
  const origin = publicOrigin(req);
  const url = new URL(origin);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ApiError(503, "Server configuration error.", "CONFIG");
  }
  return { origin, rpID: url.hostname };
}

/**
 * Synced (multi-device) passkeys do not guarantee an increasing signature
 * counter; some report 0 or reset per device. For those credentials we skip the
 * monotonic counter check by passing 0, as recommended for synced passkeys.
 * Single-device credentials keep strict counter comparison.
 */
export function storedCounterForVerification(passkey: {
  counter: number;
  deviceType: PasskeyCredentialRecord["deviceType"];
  backedUp: boolean;
}): number {
  if (passkey.deviceType === "multiDevice" || passkey.backedUp) return 0;
  return passkey.counter;
}

/** Next counter to store. Synced passkeys keep the highest value seen. */
export function nextStoredCounter(
  passkey: { counter: number; deviceType: PasskeyCredentialRecord["deviceType"]; backedUp: boolean },
  reported: number,
): number {
  if (passkey.deviceType === "multiDevice" || passkey.backedUp) return Math.max(passkey.counter, reported);
  return reported;
}

export async function storeChallenge(
  challenge: string,
  type: "registration" | "authentication",
  userId?: string | null,
): Promise<void> {
  await WebAuthnChallenge.create({
    challenge,
    type,
    userId: userId ?? null,
    expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
    usedAt: null,
  });
}

/**
 * Single-use challenge consumption. The update is atomic, so two concurrent
 * requests with the same challenge cannot both succeed. Expired challenges fail.
 */
export async function consumeChallenge(
  challenge: string,
  type: "registration" | "authentication",
  userId?: string,
): Promise<boolean> {
  const filter: Record<string, unknown> = {
    challenge,
    type,
    usedAt: null,
    expiresAt: { $gt: new Date() },
  };
  if (userId) filter.userId = userId;
  const doc = await WebAuthnChallenge.findOneAndUpdate(filter, { $set: { usedAt: new Date() } }, { new: false }).lean();
  return Boolean(doc);
}

/** Reads the challenge value from clientDataJSON so it can be looked up server-side. */
export function extractChallenge(response: Record<string, unknown>): string {
  const inner = response.response;
  if (typeof inner !== "object" || inner === null) {
    throw new ApiError(400, "That passkey response is not valid. Try again.", "PASSKEY_INVALID");
  }
  const clientDataJSON = (inner as { clientDataJSON?: unknown }).clientDataJSON;
  if (typeof clientDataJSON !== "string" || clientDataJSON.length < 20 || clientDataJSON.length > 16384) {
    throw new ApiError(400, "That passkey response is not valid. Try again.", "PASSKEY_INVALID");
  }
  let parsed: { challenge?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(clientDataJSON, "base64url").toString("utf8"));
  } catch {
    throw new ApiError(400, "That passkey response is not valid. Try again.", "PASSKEY_INVALID");
  }
  const challenge = parsed?.challenge;
  if (typeof challenge !== "string" || !/^[A-Za-z0-9_-]{16,256}$/.test(challenge)) {
    throw new ApiError(400, "That passkey response is not valid. Try again.", "PASSKEY_INVALID");
  }
  return challenge;
}

export function passkeyInfo(passkey: PasskeyCredentialRecord): PasskeyInfo {
  return {
    id: String(passkey._id),
    credentialId: passkey.credentialId,
    deviceName: passkey.deviceName,
    deviceType: passkey.deviceType,
    backedUp: passkey.backedUp,
    transports: passkey.transports ?? [],
    createdAt: new Date(passkey.createdAt).toISOString(),
    lastUsedAt: passkey.lastUsedAt ? new Date(passkey.lastUsedAt).toISOString() : null,
    deviceKeyStored: Boolean(passkey.wrappedBundle),
  };
}

export function cleanTransports(value: unknown): string[] {
  const allowed = new Set(["usb", "nfc", "ble", "internal", "hybrid"]);
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && allowed.has(v)).slice(0, 5);
}

export function passkeyDisabledMessage(): string {
  return "Passkeys are not available in this browser. Use your email and password instead.";
}
