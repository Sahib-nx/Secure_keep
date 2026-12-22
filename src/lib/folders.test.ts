import { describe, expect, it } from "vitest";
import { decryptFolderPayload, encryptFolderPayload, folderAad } from "./crypto/vault";
import { importAesKey } from "./crypto/aes";
import { randomBytes } from "./crypto/encoding";
import {
  countEntriesByFolder,
  folderNameExists,
  normalizeFolderIcon,
  resolveEntryFolderId,
  sanitizeFolderName,
  toDecryptedFolder,
} from "./folders";

describe("folder helpers", () => {
  it("sanitizes folder names and limits their length", () => {
    expect(sanitizeFolderName("  Social   Media  ")).toBe("Social Media");
    expect(sanitizeFolderName("   ")).toBe("");
    expect(sanitizeFolderName("a".repeat(100))).toHaveLength(60);
  });

  it("accepts only known folder icon keys", () => {
    expect(normalizeFolderIcon("briefcase")).toBe("briefcase");
    expect(normalizeFolderIcon("gamepad-2")).toBe("gamepad-2");
    expect(normalizeFolderIcon("../../evil")).toBe("folder");
    expect(normalizeFolderIcon(undefined)).toBe("folder");
    expect(normalizeFolderIcon(42)).toBe("folder");
  });

  it("turns decrypted payloads into safe folder records", () => {
    const dto = {
      id: "11111111-1111-4111-8111-111111111111",
      ciphertext: "AA==",
      iv: "AA==",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    expect(toDecryptedFolder(dto, { name: "  Banking ", icon: "credit-card" })).toEqual({
      id: dto.id,
      name: "Banking",
      icon: "credit-card",
      createdAt: dto.createdAt,
      updatedAt: dto.updatedAt,
    });
    expect(toDecryptedFolder(dto, { name: "Banking", icon: "unknown-icon" })?.icon).toBe("folder");
    expect(toDecryptedFolder(dto, { name: "   " })).toBeNull();
    expect(toDecryptedFolder(dto, { name: 123 })).toBeNull();
    expect(toDecryptedFolder(dto, null)).toBeNull();
  });

  it("resolves missing or deleted folders to Uncategorized", () => {
    const folderA = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
    const folderB = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };
    const folders = [folderA, folderB];
    expect(resolveEntryFolderId(undefined, folders)).toBeNull();
    expect(resolveEntryFolderId(null, folders)).toBeNull();
    expect(resolveEntryFolderId(folderA.id, folders)).toBe(folderA.id);
    expect(resolveEntryFolderId("cccccccc-cccc-4ccc-8ccc-cccccccccccc", folders)).toBeNull();
    expect(resolveEntryFolderId(folderA.id, [folderB])).toBeNull();
  });

  it("detects duplicate folder names case-insensitively, ignoring the folder being renamed", () => {
    const folders = [
      { id: "a", name: "Work" },
      { id: "b", name: "Banking" },
    ];
    expect(folderNameExists(folders, "  work ")).toBe(true);
    expect(folderNameExists(folders, "Personal")).toBe(false);
    expect(folderNameExists(folders, "work", "a")).toBe(false);
    expect(folderNameExists(folders, "banking", "a")).toBe(true);
  });

  it("counts credentials per resolved folder and puts unknowns in Uncategorized", () => {
    const folders = [{ id: "a" }, { id: "b" }];
    const entries = [
      { folderId: "a" },
      { folderId: "a" },
      { folderId: "b" },
      { folderId: "deleted-folder" },
      { folderId: null },
      {},
    ];
    const { byFolder, uncategorized } = countEntriesByFolder(entries, folders);
    expect(byFolder.get("a")).toBe(2);
    expect(byFolder.get("b")).toBe(1);
    expect(byFolder.size).toBe(2);
    expect(uncategorized).toBe(3);
  });
});

describe("encrypted folder metadata", () => {
  const vaultKeyRaw = randomBytes(32);

  it("round-trips folder metadata with the Vault Key", async () => {
    const vaultKey = await importAesKey(vaultKeyRaw);
    const id = "11111111-1111-4111-8111-111111111111";
    const ownerId = "owner-1";
    const content = await encryptFolderPayload(id, ownerId, { name: "Work", icon: "briefcase" }, vaultKey);
    // The server-visible ciphertext does not contain the folder name.
    expect(Buffer.from(content.ciphertext, "base64").toString("utf8")).not.toContain("Work");
    const payload = await decryptFolderPayload(id, ownerId, content, vaultKey);
    expect(payload).toEqual({ name: "Work", icon: "briefcase" });
  });

  it("binds ciphertext to the folder id and owner and rejects other keys", async () => {
    const vaultKey = await importAesKey(vaultKeyRaw);
    const otherKey = await importAesKey(randomBytes(32));
    const id = "11111111-1111-4111-8111-111111111111";
    const content = await encryptFolderPayload(id, "owner-1", { name: "Banking", icon: "credit-card" }, vaultKey);

    await expect(decryptFolderPayload(id, "owner-2", content, vaultKey)).rejects.toThrow();
    await expect(
      decryptFolderPayload("22222222-2222-4222-8222-222222222222", "owner-1", content, vaultKey),
    ).rejects.toThrow();
    await expect(decryptFolderPayload(id, "owner-1", content, otherKey)).rejects.toThrow();
    expect(folderAad(id, "owner-1")).not.toBe(folderAad(id, "owner-2"));
  });
});
