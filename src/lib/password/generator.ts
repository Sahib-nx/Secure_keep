import { randomBytes } from "@/lib/crypto/encoding";
import { EFF_WORDLIST } from "./wordlist";

export const CHARSETS = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  numbers: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
} as const;

export const AMBIGUOUS = new Set(["I", "l", "1", "O", "0", "o"]);

export type PasswordOptions = {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
};

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  excludeAmbiguous: true,
};

export type PassphraseOptions = {
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
};

export const DEFAULT_PASSPHRASE_OPTIONS: PassphraseOptions = {
  words: 6,
  separator: "-",
  capitalize: true,
  includeNumber: true,
};

/** Uniform random integer in [0, max) using 32-bit rejection sampling over CSPRNG bytes. */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 0x100000000) throw new Error("Invalid random range");
  if (max === 1) return 0;
  const limit = Math.floor(0x100000000 / max) * max;
  for (;;) {
    const bytes = randomBytes(4);
    const value = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    if (value < limit) return value % max;
  }
}

function filterAmbiguous(chars: string, exclude: boolean): string {
  if (!exclude) return chars;
  return Array.from(chars)
    .filter((ch) => !AMBIGUOUS.has(ch))
    .join("");
}

export function selectedCharsets(options: PasswordOptions): string[] {
  const sets: string[] = [];
  if (options.lowercase) sets.push(filterAmbiguous(CHARSETS.lowercase, options.excludeAmbiguous));
  if (options.uppercase) sets.push(filterAmbiguous(CHARSETS.uppercase, options.excludeAmbiguous));
  if (options.numbers) sets.push(filterAmbiguous(CHARSETS.numbers, options.excludeAmbiguous));
  if (options.symbols) sets.push(filterAmbiguous(CHARSETS.symbols, options.excludeAmbiguous));
  return sets.filter((s) => s.length > 0);
}

export function generatePassword(options: PasswordOptions): string {
  if (!Number.isInteger(options.length) || options.length < 8 || options.length > 64) {
    throw new Error("Password length must be between 8 and 64.");
  }
  const sets = selectedCharsets(options);
  if (sets.length === 0) throw new Error("Select at least one character type.");
  if (options.length < sets.length) throw new Error("Password is too short for the selected character types.");

  const pool = sets.join("");
  const chars: string[] = [];
  for (const set of sets) chars.push(set[randomInt(set.length)]);
  while (chars.length < options.length) chars.push(pool[randomInt(pool.length)]);

  // Fisher-Yates shuffle with CSPRNG so the required characters are not predictable.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function generatePassphrase(options: PassphraseOptions): string {
  const count = Math.max(4, Math.min(10, Math.round(options.words)));
  const separator = options.separator.slice(0, 3);
  const words: string[] = [];
  for (let i = 0; i < count; i += 1) {
    let word = EFF_WORDLIST[randomInt(EFF_WORDLIST.length)];
    if (options.capitalize) word = word.charAt(0).toUpperCase() + word.slice(1);
    words.push(word);
  }
  if (options.includeNumber) {
    const index = randomInt(words.length);
    words[index] = `${words[index]}${randomInt(10)}`;
  }
  return words.join(separator);
}

export function passwordEntropy(options: PasswordOptions): number {
  const sets = selectedCharsets(options);
  const poolSize = sets.reduce((sum, set) => sum + set.length, 0);
  if (poolSize === 0) return 0;
  return options.length * Math.log2(poolSize);
}

export function passphraseEntropy(options: PassphraseOptions): number {
  const count = Math.max(4, Math.min(10, Math.round(options.words)));
  const base = count * Math.log2(EFF_WORDLIST.length);
  return base + (options.includeNumber ? Math.log2(count * 10) : 0);
}

export function formatEntropy(bits: number): string {
  if (!Number.isFinite(bits) || bits <= 0) return "0 bits";
  return `${Math.round(bits)} bits`;
}
