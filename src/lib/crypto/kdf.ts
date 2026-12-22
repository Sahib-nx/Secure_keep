import { argon2id } from "hash-wasm";
import { KDF_LIMITS } from "@/lib/constants";
import type { KdfParams } from "@/lib/types";
import { importAesKey } from "./aes";
import { base64ToBytes, bytesToBase64, randomBytes } from "./encoding";

export const DEFAULT_KDF = {
  memoryKiB: KDF_LIMITS.memoryKiB.default,
  iterations: KDF_LIMITS.iterations.default,
  parallelism: KDF_LIMITS.parallelism.default,
} as const;

export function generateKdfParams(): KdfParams {
  return { salt: bytesToBase64(randomBytes(16)), ...DEFAULT_KDF };
}

export type DerivedPasswordKeys = {
  authSecret: string;
  kek: CryptoKey;
};

/**
 * Derives 64 bytes with Argon2id and splits them into independent values:
 * bytes 0..31 = auth secret (sent to the server), bytes 32..63 = KEK (never leaves the device).
 */
export async function derivePasswordKeys(password: string, kdf: KdfParams): Promise<DerivedPasswordKeys> {
  const output = await deriveArgon2(password, base64ToBytes(kdf.salt), 64, kdf);
  const authSecret = bytesToBase64(output.subarray(0, 32));
  const kekBytes = output.slice(32, 64);
  const kek = await importAesKey(kekBytes);
  output.fill(0);
  kekBytes.fill(0);
  return { authSecret, kek };
}

/**
 * Derives only the auth secret. Used to re-authenticate without unlocking the vault.
 * Argon2id output depends on the requested length, so this MUST derive 64 bytes and
 * take the first half, exactly like derivePasswordKeys().
 */
export async function deriveAuthSecret(password: string, kdf: KdfParams): Promise<string> {
  const output = await deriveArgon2(password, base64ToBytes(kdf.salt), 64, kdf);
  const authSecret = bytesToBase64(output.subarray(0, 32));
  output.fill(0);
  return authSecret;
}

export async function deriveArgon2(
  passphrase: string,
  salt: Uint8Array,
  hashLength: number,
  params: Pick<KdfParams, "memoryKiB" | "iterations" | "parallelism">,
): Promise<Uint8Array> {
  return argon2id({
    password: passphrase,
    salt,
    parallelism: params.parallelism,
    iterations: params.iterations,
    memorySize: params.memoryKiB,
    hashLength,
    outputType: "binary",
  });
}
