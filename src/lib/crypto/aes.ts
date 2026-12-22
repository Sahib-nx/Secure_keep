import { base64ToBytes, bytesToBase64, randomBytes, textDecoder, textEncoder } from "./encoding";
import type { WrappedKey } from "@/lib/types";

const AES_GCM = "AES-GCM";
const IV_BYTES = 12;

function aadBytes(aad?: string): Uint8Array | undefined {
  return aad === undefined ? undefined : textEncoder.encode(aad);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function importAesKey(
  raw: Uint8Array,
  usages: KeyUsage[] = ["encrypt", "decrypt"],
  extractable = false,
): Promise<CryptoKey> {
  if (raw.byteLength !== 32) throw new Error("AES-256 key must be 32 bytes");
  return globalThis.crypto.subtle.importKey("raw", toArrayBuffer(raw), { name: AES_GCM }, extractable, usages);
}

export async function encryptBytes(key: CryptoKey, plaintext: Uint8Array, aad?: string): Promise<WrappedKey> {
  const iv = randomBytes(IV_BYTES);
  const algorithm: AesGcmParams = { name: AES_GCM, iv: toArrayBuffer(iv), tagLength: 128 };
  const additional = aadBytes(aad);
  if (additional) algorithm.additionalData = toArrayBuffer(additional);
  const cipher = await globalThis.crypto.subtle.encrypt(algorithm, key, toArrayBuffer(plaintext));
  return { ciphertext: bytesToBase64(new Uint8Array(cipher)), iv: bytesToBase64(iv) };
}

export async function decryptBytes(key: CryptoKey, wrapped: WrappedKey, aad?: string): Promise<Uint8Array> {
  const iv = base64ToBytes(wrapped.iv);
  const ciphertext = base64ToBytes(wrapped.ciphertext);
  if (iv.byteLength !== IV_BYTES) throw new Error("Invalid nonce length");
  const algorithm: AesGcmParams = { name: AES_GCM, iv: toArrayBuffer(iv), tagLength: 128 };
  const additional = aadBytes(aad);
  if (additional) algorithm.additionalData = toArrayBuffer(additional);
  try {
    const plain = await globalThis.crypto.subtle.decrypt(algorithm, key, toArrayBuffer(ciphertext));
    return new Uint8Array(plain);
  } catch {
    throw new Error("Decryption failed");
  }
}

export async function encryptJson<T>(key: CryptoKey, value: T, aad?: string): Promise<WrappedKey> {
  return encryptBytes(key, textEncoder.encode(JSON.stringify(value)), aad);
}

export async function decryptJson<T>(key: CryptoKey, wrapped: WrappedKey, aad?: string): Promise<T> {
  const bytes = await decryptBytes(key, wrapped, aad);
  return JSON.parse(textDecoder.decode(bytes)) as T;
}

/** Wraps raw 32-byte key material with an AES-GCM key. */
export async function wrapRawKey(rawKey: Uint8Array, wrappingKey: CryptoKey, aad: string): Promise<WrappedKey> {
  return encryptBytes(wrappingKey, rawKey, aad);
}

/** Unwraps raw 32-byte key material and confirms its length. */
export async function unwrapRawKey(wrapped: WrappedKey, wrappingKey: CryptoKey, aad: string): Promise<Uint8Array> {
  const raw = await decryptBytes(wrappingKey, wrapped, aad);
  if (raw.byteLength !== 32) throw new Error("Invalid wrapped key");
  return raw;
}
