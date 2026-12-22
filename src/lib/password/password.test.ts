import { describe, expect, it } from "vitest";
import {
  AMBIGUOUS,
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  generatePassphrase,
  generatePassword,
  passphraseEntropy,
  passwordEntropy,
} from "./generator";
import { analyzeVault, estimatePasswordEntropy, ratePassword } from "./strength";
import { flattenZodError, clientRegisterSchema, registerSchema, updateSharesSchema } from "@/lib/validation";
import { generateKdfParams } from "@/lib/crypto/kdf";

const ALL = { length: 24, uppercase: true, lowercase: true, numbers: true, symbols: true, excludeAmbiguous: true };

describe("password generator", () => {
  it("uses every selected character class and excludes ambiguous characters", () => {
    for (let i = 0; i < 25; i += 1) {
      const value = generatePassword(ALL);
      expect(value).toHaveLength(24);
      expect(value).toMatch(/[A-Z]/);
      expect(value).toMatch(/[a-z]/);
      expect(value).toMatch(/[0-9]/);
      expect(value).toMatch(/[^A-Za-z0-9]/);
      for (const ch of value) expect(AMBIGUOUS.has(ch)).toBe(false);
    }
  });

  it("generates different values and respects length limits and enabled sets", () => {
    const values = new Set(Array.from({ length: 20 }, () => generatePassword({ ...ALL, length: 16 })));
    expect(values.size).toBe(20);
    const digitsOnly = generatePassword({ length: 12, uppercase: false, lowercase: false, numbers: true, symbols: false, excludeAmbiguous: true });
    expect(digitsOnly).toMatch(/^[2-9]{12}$/);
    expect(() => generatePassword({ ...ALL, length: 4 })).toThrow();
    expect(() => generatePassword({ ...ALL, length: 80 })).toThrow();
    expect(() => generatePassword({ ...ALL, uppercase: false, lowercase: false, numbers: false, symbols: false })).toThrow();
    expect(passwordEntropy({ ...ALL, length: 20 })).toBeGreaterThan(120);
  });

  it("builds memorable passphrases from real words with the chosen shape", () => {
    const phrase = generatePassphrase({ words: 6, separator: "-", capitalize: true, includeNumber: true });
    const parts = phrase.split("-");
    expect(parts).toHaveLength(6);
    expect(parts.every((p) => /^[A-Z][a-z]+\d?$/.test(p))).toBe(true);
    expect(parts.some((p) => /\d$/.test(p))).toBe(true);
    expect(passphraseEntropy(DEFAULT_PASSPHRASE_OPTIONS)).toBeGreaterThan(80);
    expect(generatePassphrase({ words: 4, separator: " ", capitalize: false, includeNumber: false }).split(" ")).toHaveLength(4);
  });
});

describe("password strength and vault analysis", () => {
  it("rates common and short passwords as weak, and long random ones as strong", () => {
    expect(ratePassword("password123").score).toBeLessThanOrEqual(1);
    expect(ratePassword("123456").score).toBe(0);
    expect(ratePassword("aaaaaaaaaaaa").score).toBe(0);
    expect(estimatePasswordEntropy("Q7!vR2#mX9@kLp4$zT6&")).toBeGreaterThan(90);
    expect(ratePassword("correct-horse-battery-staple-42!").score).toBeGreaterThanOrEqual(3);
    expect(ratePassword("").score).toBe(0);
  });

  it("finds weak, reused, and old passwords without exposing plaintext", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const old = "2025-01-01T00:00:00Z";
    const recent = "2026-12-01T00:00:00Z";
    const strongA = "Q7!vR2#mX9@kLp4$zT6&aB";
    const analysis = analyzeVault(
      [
        { id: "1", name: "Bank", username: "a", password: "password123", updatedAt: old },
        { id: "2", name: "Email", username: "a", password: strongA, updatedAt: recent },
        { id: "3", name: "Shop", username: "a", password: strongA, updatedAt: old },
        { id: "4", name: "Stream", username: "a", password: "Z9!rT4#pL2@xV8$kM6&q", updatedAt: recent },
      ],
      now,
      { mfaEnabled: false },
    );
    expect(analysis.total).toBe(4);
    expect(analysis.weak.map((w) => w.entryId)).toContain("1");
    expect(analysis.reused).toHaveLength(1);
    expect(analysis.reused[0].items.map((i) => i.entryId).sort()).toEqual(["2", "3"]);
    expect(analysis.reusedItemCount).toBe(2);
    expect(analysis.old.map((o) => o.entryId).sort()).toEqual(["1", "3"]);
    expect(analysis.score).toBeLessThan(80);
    expect(analysis.recommendations.map((r) => r.id)).toEqual(expect.arrayContaining(["weak", "reused", "old", "mfa"]));
    expect(JSON.stringify(analysis)).not.toContain(strongA);
    expect(JSON.stringify(analysis)).not.toContain("password123");
  });

  it("gives an empty vault a clean score with a starting recommendation", () => {
    const analysis = analyzeVault([]);
    expect(analysis.score).toBe(100);
    expect(analysis.grade).toBe("Excellent");
    expect(analysis.recommendations[0].id).toBe("start");
  });
});

describe("input validation", () => {
  it("rejects mismatched registration passwords and invalid server payloads", () => {
    const mismatch = clientRegisterSchema.safeParse({
      name: "Maya",
      email: "maya@example.com",
      password: "long-enough-password",
      confirmPassword: "different-password",
    });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) expect(flattenZodError(mismatch.error).confirmPassword).toMatch(/do not match/);

    const badSecret = registerSchema.safeParse({
      name: "Maya",
      email: "maya@example.com",
      authSecret: "short",
      kdf: generateKdfParams(),
      publicKeyJwk: { kty: "EC", crv: "P-256", x: "a".repeat(43), y: "b".repeat(43) },
      wrappedVaultKey: { ciphertext: "AAAA", iv: "AAAA" },
      wrappedIdentityKey: { ciphertext: "AAAA", iv: "AAAA" },
      wrappedRecoveryBundle: { ciphertext: "AAAA", iv: "AAAA" },
      recoveryVerifier: "short",
    });
    expect(badSecret.success).toBe(false);
  });

  it("rejects duplicate share recipients", () => {
    const envelope = {
      ephemeralPublicKey: { kty: "EC", crv: "P-256", x: "a".repeat(43), y: "b".repeat(43) },
      salt: "AAAAAAAAAAAAAAAAAAAAAA==",
      iv: "AAAAAAAAAAAAAAAA",
      ciphertext: "A".repeat(64),
    };
    const parsed = updateSharesSchema.safeParse({
      ciphertext: "A".repeat(64),
      iv: "AAAAAAAAAAAAAAAA",
      wrappedKey: { ciphertext: "A".repeat(64), iv: "AAAAAAAAAAAAAAAA" },
      shares: [
        { recipientId: "a".repeat(24), envelope },
        { recipientId: "a".repeat(24), envelope },
      ],
    });
    expect(parsed.success).toBe(false);
  });
});
