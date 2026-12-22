import type { ShareEnvelope } from "@/lib/types";
import { decryptBytes, encryptBytes } from "./aes";
import { base64ToBytes, bytesToBase64, randomBytes, textEncoder } from "./encoding";

const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export type ShareContext = { entryId: string; ownerId: string; recipientId: string };

export function shareInfo(ctx: ShareContext): string {
  return `hearth:share:v1:${ctx.entryId}:${ctx.ownerId}:${ctx.recipientId}`;
}

export function cleanPublicJwk(jwk: JsonWebKey): JsonWebKey {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) {
    throw new Error("Invalid public key");
  }
  return { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true };
}

export async function generateIdentityKeyPair(): Promise<{
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
  privateKey: CryptoKey;
}> {
  const pair = await globalThis.crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
  const publicKeyJwk = cleanPublicJwk(await globalThis.crypto.subtle.exportKey("jwk", pair.publicKey));
  const privateKeyJwk = await globalThis.crypto.subtle.exportKey("jwk", pair.privateKey);
  const privateKey = await importIdentityPrivateKey(privateKeyJwk);
  return { publicKeyJwk, privateKeyJwk, privateKey };
}

export async function importIdentityPrivateKey(jwk: JsonWebKey): Promise<CryptoKey> {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.d) throw new Error("Invalid identity key");
  return globalThis.crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d, ext: true },
    ECDH,
    // Exportable in memory only. Needed to re-wrap the key on password change and
    // to rebuild the recovery bundle. It is never written to storage in plaintext.
    true,
    ["deriveBits"],
  );
}

export async function importIdentityPublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  const clean = cleanPublicJwk(jwk);
  return globalThis.crypto.subtle.importKey("jwk", clean, ECDH, false, []);
}

export async function exportIdentityPrivateJwk(key: CryptoKey): Promise<JsonWebKey> {
  if (!key.extractable) throw new Error("Identity key is not exportable");
  return globalThis.crypto.subtle.exportKey("jwk", key);
}

async function deriveShareAesKey(sharedSecret: ArrayBuffer, salt: Uint8Array, info: string): Promise<CryptoKey> {
  const hkdfKey = await globalThis.crypto.subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"]);
  return globalThis.crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: toArrayBuffer(salt), info: toArrayBuffer(textEncoder.encode(info)) },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Wraps an item content key for one recipient using ephemeral ECDH + HKDF + AES-256-GCM. */
export async function wrapShareKey(
  rawItemKey: Uint8Array,
  recipientPublicJwk: JsonWebKey,
  ctx: ShareContext,
): Promise<ShareEnvelope> {
  if (rawItemKey.byteLength !== 32) throw new Error("Item key must be 32 bytes");
  const recipientPublicKey = await importIdentityPublicKey(recipientPublicJwk);
  const ephemeral = await globalThis.crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
  const sharedSecret = await globalThis.crypto.subtle.deriveBits(
    { name: "ECDH", public: recipientPublicKey },
    ephemeral.privateKey,
    256,
  );
  const salt = randomBytes(16);
  const info = shareInfo(ctx);
  const aesKey = await deriveShareAesKey(sharedSecret, salt, info);
  const wrapped = await encryptBytes(aesKey, rawItemKey, info);
  const ephemeralPublicKey = cleanPublicJwk(await globalThis.crypto.subtle.exportKey("jwk", ephemeral.publicKey));
  return {
    ephemeralPublicKey,
    salt: bytesToBase64(salt),
    iv: wrapped.iv,
    ciphertext: wrapped.ciphertext,
  };
}

/** Unwraps a content key with the recipient's identity private key. */
export async function unwrapShareKey(
  envelope: ShareEnvelope,
  recipientPrivateKey: CryptoKey,
  ctx: ShareContext,
): Promise<Uint8Array> {
  const ephemeralPublicKey = await importIdentityPublicKey(envelope.ephemeralPublicKey);
  const sharedSecret = await globalThis.crypto.subtle.deriveBits(
    { name: "ECDH", public: ephemeralPublicKey },
    recipientPrivateKey,
    256,
  );
  const salt = base64ToBytes(envelope.salt);
  if (salt.byteLength !== 16) throw new Error("Invalid share envelope salt");
  const info = shareInfo(ctx);
  const aesKey = await deriveShareAesKey(sharedSecret, salt, info);
  const raw = await decryptBytes(aesKey, { ciphertext: envelope.ciphertext, iv: envelope.iv }, info);
  if (raw.byteLength !== 32) throw new Error("Invalid shared key");
  return raw;
}
