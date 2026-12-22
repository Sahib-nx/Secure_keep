import { importAesKey } from "./aes";
import { bytesToBase64, randomBytes, textEncoder } from "./encoding";

// 32 symbols: no 0/O, 1/I. 48 symbols = 240 bits of entropy.
export const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const RECOVERY_GROUPS = 8;
export const RECOVERY_GROUP_SIZE = 6;
export const RECOVERY_LENGTH = RECOVERY_GROUPS * RECOVERY_GROUP_SIZE;

export function generateRecoveryCode(): string {
  let out = "";
  const groups: string[] = [];
  for (let g = 0; g < RECOVERY_GROUPS; g += 1) {
    let group = "";
    for (let i = 0; i < RECOVERY_GROUP_SIZE; i += 1) {
      // Rejection sampling keeps every symbol equally likely.
      let value = 0;
      do {
        value = randomBytes(1)[0];
      } while (value >= 224); // 224 is the largest multiple of 32 below 256
      group += RECOVERY_ALPHABET[value % RECOVERY_ALPHABET.length];
    }
    groups.push(group);
    out += group;
  }
  return groups.join("-");
}

export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidRecoveryCode(input: string): boolean {
  const normalized = normalizeRecoveryCode(input);
  if (normalized.length !== RECOVERY_LENGTH) return false;
  for (const ch of normalized) if (!RECOVERY_ALPHABET.includes(ch)) return false;
  return true;
}

async function sha256(text: string): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", textEncoder.encode(text));
  return new Uint8Array(digest);
}

/** Value sent to the server as proof of recovery-code knowledge. The server hashes it again. */
export async function recoveryVerifierFor(code: string): Promise<string> {
  return bytesToBase64(await sha256(`hearth:recovery-verifier:v1:${normalizeRecoveryCode(code)}`));
}

/** AES key that wraps the recovery bundle. Derived from the high-entropy code with SHA-256. */
export async function recoveryKekFor(code: string): Promise<CryptoKey> {
  const bytes = await sha256(`hearth:recovery-kek:v1:${normalizeRecoveryCode(code)}`);
  return importAesKey(bytes);
}
