import { describe, expect, it } from "vitest";
import { decryptBytes, encryptBytes, importAesKey } from "./aes";
import { base64ToBytes, randomBytes, textDecoder, textEncoder } from "./encoding";
import { exportIdentityPrivateJwk, unwrapShareKey, wrapShareKey } from "./identity";
import { deriveAuthSecret, derivePasswordKeys, generateKdfParams } from "./kdf";
import {
  buildRecoveryBundle,
  createKeyringMaterial,
  rewrapKeyring,
  unwrapKeyring,
  unwrapRecoveryBundle,
  wrapRecoveryBundle,
  type Keyring,
} from "./keyring";
import { generateRecoveryCode, isValidRecoveryCode, normalizeRecoveryCode, recoveryKekFor, recoveryVerifierFor } from "./recovery";
import { decryptItemWithRawKey, decryptOwnedItem, encryptExistingItem, encryptNewItem, newItemId } from "./vault";
import { createBackupFile, openBackupFile } from "./backup";

const PASSWORD = "correct horse battery staple 42!";

async function freshKeyring(): Promise<{ keyring: Keyring; kek: CryptoKey; publicKeyJwk: JsonWebKey; privateJwk: JsonWebKey }> {
  const kdf = generateKdfParams();
  const { kek } = await derivePasswordKeys(PASSWORD, kdf);
  const material = await createKeyringMaterial(kek);
  return {
    keyring: { vaultKey: material.vaultKey, vaultKeyRaw: material.vaultKeyRaw, identityPrivateKey: material.identityPrivateKey },
    kek,
    publicKeyJwk: material.publicKeyJwk,
    privateJwk: material.privateKeyJwk,
  };
}

describe("password KDF", () => {
  it("derives a deterministic auth secret and a separate KEK from Argon2id", async () => {
    const kdf = generateKdfParams();
    const first = await derivePasswordKeys(PASSWORD, kdf);
    const second = await derivePasswordKeys(PASSWORD, kdf);
    expect(first.authSecret).toBe(second.authSecret);
    expect(base64ToBytes(first.authSecret)).toHaveLength(32);
    expect(await deriveAuthSecret(PASSWORD, kdf)).toBe(first.authSecret);

    // Same password, different salt: the auth secret changes, and the old KEK cannot decrypt new data.
    const other = await derivePasswordKeys(PASSWORD, generateKdfParams());
    expect(other.authSecret).not.toBe(first.authSecret);
    const wrapped = await encryptBytes(first.kek, textEncoder.encode("secret"), "test-aad");
    await expect(decryptBytes(other.kek, wrapped, "test-aad")).rejects.toThrow();
  });
});

describe("AES-256-GCM helpers", () => {
  it("round-trips, uses unique nonces, and rejects tampering or wrong AAD", async () => {
    const key = await importAesKey(randomBytes(32));
    const one = await encryptBytes(key, textEncoder.encode("hello vault"), "aad-1");
    const two = await encryptBytes(key, textEncoder.encode("hello vault"), "aad-1");
    expect(one.iv).not.toBe(two.iv);
    expect(one.ciphertext).not.toBe(two.ciphertext);
    expect(textDecoder.decode(await decryptBytes(key, one, "aad-1"))).toBe("hello vault");

    await expect(decryptBytes(key, one, "aad-2")).rejects.toThrow();
    const bytes = base64ToBytes(one.ciphertext);
    bytes[0] ^= 0xff;
    await expect(
      decryptBytes(key, { ciphertext: Buffer.from(bytes).toString("base64"), iv: one.iv }, "aad-1"),
    ).rejects.toThrow();
  });
});

describe("key hierarchy", () => {
  it("wraps and unwraps the Vault Key and identity key, and supports password re-wrapping", async () => {
    const { keyring, kek, privateJwk } = await freshKeyring();
    // Rebuild envelopes from a fresh registration-like flow by wrapping the same keyring.
    const newKek = await importAesKey(randomBytes(32));
    const envelopes = await rewrapKeyring(newKek, keyring);
    await expect(unwrapKeyring(kek, envelopes)).rejects.toThrow();
    const unlocked = await unwrapKeyring(newKek, envelopes);
    expect(Buffer.from(unlocked.vaultKeyRaw).toString("base64")).toBe(Buffer.from(keyring.vaultKeyRaw).toString("base64"));
    const exported = await exportIdentityPrivateJwk(unlocked.identityPrivateKey);
    expect(exported.d).toBe(privateJwk.d);
  });

  it("creates a recovery bundle that only the matching recovery code can open", async () => {
    const { keyring } = await freshKeyring();
    const code = generateRecoveryCode();
    const bundle = await buildRecoveryBundle(keyring);
    const wrapped = await wrapRecoveryBundle(bundle, await recoveryKekFor(code));
    const { keyring: recovered } = await unwrapRecoveryBundle(wrapped, await recoveryKekFor(code));
    expect(Buffer.from(recovered.vaultKeyRaw).toString("base64")).toBe(Buffer.from(keyring.vaultKeyRaw).toString("base64"));

    const otherCode = generateRecoveryCode();
    await expect(unwrapRecoveryBundle(wrapped, await recoveryKekFor(otherCode))).rejects.toThrow();

    // A new KEK wraps the recovered keyring, so password/account keys can change without touching items.
    const newKek = await importAesKey(randomBytes(32));
    const envelopes = await rewrapKeyring(newKek, recovered);
    const unlocked = await unwrapKeyring(newKek, envelopes);
    expect(Buffer.from(unlocked.vaultKeyRaw).toString("base64")).toBe(Buffer.from(keyring.vaultKeyRaw).toString("base64"));
  });

  it("generates high-entropy, well-formed recovery codes", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10; i += 1) {
      const code = generateRecoveryCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}(-[A-HJ-NP-Z2-9]{6}){7}$/);
      expect(isValidRecoveryCode(code)).toBe(true);
      expect(isValidRecoveryCode(code.toLowerCase().replace(/-/g, " "))).toBe(true);
      expect(isValidRecoveryCode(code.slice(0, 20))).toBe(false);
      expect(normalizeRecoveryCode(code)).toHaveLength(48);
      seen.add(code);
    }
    expect(seen.size).toBe(10);
    expect(await recoveryVerifierFor(generateRecoveryCode())).toHaveLength(44);
  });
});

describe("vault item encryption", () => {
  const payload = {
    name: "Northstar Bank",
    url: "https://bank.example",
    username: "maya@example.com",
    password: "a-very-long-random-password!",
    notes: "Recovery code in the safe",
    folder: "Finance",
    tags: ["bank", "family"],
    favorite: true,
  };

  it("encrypts with a per-item key and binds ciphertext to item and owner", async () => {
    const { keyring } = await freshKeyring();
    const id = newItemId();
    const encrypted = await encryptNewItem("entry", id, "owner-a", payload, keyring.vaultKey);
    const decrypted = await decryptOwnedItem<typeof payload>("entry", id, "owner-a", encrypted, keyring.vaultKey);
    expect(decrypted).toEqual(payload);

    await expect(decryptOwnedItem("entry", id, "owner-b", encrypted, keyring.vaultKey)).rejects.toThrow();
    await expect(decryptOwnedItem("note", id, "owner-a", encrypted, keyring.vaultKey)).rejects.toThrow();

    const updatedPayload = { ...payload, password: "another-new-password" };
    const updated = await encryptExistingItem("entry", id, "owner-a", updatedPayload, encrypted.wrappedKey, keyring.vaultKey);
    expect(updated.ciphertext).not.toBe(encrypted.ciphertext);
    expect(await decryptOwnedItem("entry", id, "owner-a", { ...updated, wrappedKey: encrypted.wrappedKey }, keyring.vaultKey)).toEqual(updatedPayload);

    const tampered = { ...updated, ciphertext: updated.ciphertext.slice(0, -4) + "AAAA" };
    await expect(decryptOwnedItem("entry", id, "owner-a", { ...tampered, wrappedKey: encrypted.wrappedKey }, keyring.vaultKey)).rejects.toThrow();
  });

  it("lets only the intended recipient unwrap a shared item key", async () => {
    const owner = await freshKeyring();
    const recipient = await freshKeyring();
    const other = await freshKeyring();
    const id = newItemId();
    const encrypted = await encryptNewItem("entry", id, "owner-a", payload, owner.keyring.vaultKey);
    const ctx = { entryId: id, ownerId: "owner-a", recipientId: "recipient-b" };
    const envelope = await wrapShareKey(encrypted.rawKey, recipient.publicKeyJwk, ctx);

    const unwrapped = await unwrapShareKey(envelope, recipient.keyring.identityPrivateKey, ctx);
    expect(Buffer.from(unwrapped).toString("base64")).toBe(Buffer.from(encrypted.rawKey).toString("base64"));
    const sharedPayload = await decryptItemWithRawKey("entry", id, "owner-a", encrypted, unwrapped);
    expect(sharedPayload).toEqual(payload);

    await expect(unwrapShareKey(envelope, owner.keyring.identityPrivateKey, ctx)).rejects.toThrow();
    await expect(unwrapShareKey(envelope, other.keyring.identityPrivateKey, ctx)).rejects.toThrow();
    await expect(
      unwrapShareKey(envelope, recipient.keyring.identityPrivateKey, { ...ctx, entryId: newItemId() }),
    ).rejects.toThrow();
    await expect(
      unwrapShareKey(envelope, recipient.keyring.identityPrivateKey, { ...ctx, ownerId: "owner-x" }),
    ).rejects.toThrow();
  });
});

describe("encrypted backup", () => {
  const data = {
    entries: [
      {
        name: "Northstar Bank",
        url: "https://bank.example",
        username: "maya@example.com",
        password: "a-very-long-random-password!",
        notes: "note",
        folder: "Finance",
        tags: ["bank"],
        favorite: true,
      },
    ],
    notes: [{ title: "Wi-Fi", content: "guest password", category: "Family", tags: ["home"], favorite: false }],
  };

  it("round-trips, verifies integrity, and rejects a wrong passphrase or damaged file", async () => {
    const file = await createBackupFile("backup passphrase 123", data);
    const serialized = JSON.stringify(file);
    expect(serialized).not.toContain("Northstar");
    expect(serialized).not.toContain("a-very-long-random-password");

    const opened = await openBackupFile(JSON.parse(serialized), "backup passphrase 123");
    expect(opened.entries).toHaveLength(1);
    expect(opened.entries[0].password).toBe(data.entries[0].password);
    expect(opened.notes[0].content).toBe("guest password");

    await expect(openBackupFile(file, "wrong passphrase 123")).rejects.toThrow(/Could not open/);
    const tampered = { ...file, ciphertext: file.ciphertext.slice(0, -6) + "AAAAAA" };
    await expect(openBackupFile(tampered, "backup passphrase 123")).rejects.toThrow(/Could not open/);
    await expect(openBackupFile({ hello: "world" }, "backup passphrase 123")).rejects.toThrow(/not a valid/);
  });
});
