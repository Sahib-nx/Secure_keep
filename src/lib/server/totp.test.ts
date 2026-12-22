import { beforeAll, describe, expect, it } from "vitest";
import {
  consumeBackupCode,
  decryptMfaSecret,
  encryptMfaSecret,
  generateBackupCodes,
  generateTotpSecret,
  hashBackupCode,
  otpauthUrl,
  totpCode,
  verifyTotp,
} from "./totp";

beforeAll(() => {
  process.env.APP_SECRET = "unit-test-secret-that-is-long-enough-for-hmac";
});

describe("TOTP", () => {
  it("accepts the current, previous, and next step and rejects other steps", () => {
    const secret = generateTotpSecret();
    const step = Math.floor(Date.now() / 1000 / 30);
    const now = step * 30 * 1000;
    const code = totpCode(secret, step);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotp(secret, code, now)).toBe(step);
    expect(verifyTotp(secret, totpCode(secret, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(secret, totpCode(secret, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(secret, totpCode(secret, step + 3), now)).toBeNull();
    expect(verifyTotp(secret, "000000", now)).toBeNull();
    expect(verifyTotp(generateTotpSecret(), code, now)).toBeNull();
  });

  it("builds a standards-shaped otpauth URL", () => {
    const secret = generateTotpSecret();
    const url = otpauthUrl("maya@example.com", secret);
    expect(url).toContain("otpauth://totp/Secure%20Keep%3Amaya%40example.com");
    expect(url).toContain(`secret=${secret}`);
    expect(url).toContain("issuer=Secure+Keep");
  });

  it("encrypts secrets at rest with authenticated encryption", () => {
    const secret = generateTotpSecret();
    const encrypted = encryptMfaSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(encrypted.startsWith("v1.")).toBe(true);
    expect(decryptMfaSecret(encrypted)).toBe(secret);
    const parts = encrypted.split(".");
    parts[2] = parts[2].slice(0, -2) + "AA";
    expect(() => decryptMfaSecret(parts.join("."))).toThrow();
  });
});

describe("backup codes", () => {
  it("hashes codes and consumes each one only once", () => {
    const { plain, hashes } = generateBackupCodes(8);
    expect(plain).toHaveLength(8);
    expect(hashes).toHaveLength(8);
    expect(new Set(plain).size).toBe(8);
    expect(plain[0]).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    expect(hashBackupCode(plain[0])).toBe(hashBackupCode(plain[0].toLowerCase()));
    expect(hashes).not.toContain(plain[0]);

    const remaining = consumeBackupCode(hashes, plain[0]);
    expect(remaining).not.toBeNull();
    expect(remaining).toHaveLength(7);
    expect(consumeBackupCode(remaining!, plain[0])).toBeNull();
    expect(consumeBackupCode(remaining!, plain[1])).toHaveLength(6);
  });
});
