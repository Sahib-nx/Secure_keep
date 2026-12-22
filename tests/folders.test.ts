import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { importAesKey } from "@/lib/crypto/aes";
import {
  decryptFolderPayload,
  decryptOwnedItem,
  encryptExistingItem,
  encryptFolderPayload,
  encryptNewItem,
  newItemId,
  folderAad,
} from "@/lib/crypto/vault";
import { resolveEntryFolderId, toDecryptedFolder } from "@/lib/folders";
import type { VaultPayload } from "@/lib/types";
import { api, makeEnvelope, makeIdentityJwk, registerVerifiedUser, type TestUser } from "./helpers/api";

function entryPayload(name: string, extra: Partial<VaultPayload> = {}): VaultPayload {
  return {
    name,
    url: "https://example.com",
    username: "user@example.com",
    password: "secret-password",
    notes: "",
    tags: [],
    favorite: false,
    ...extra,
  };
}

async function createFolder(cookie: string, ownerId: string, vaultKey: CryptoKey, name: string, icon: string) {
  const id = newItemId();
  const content = await encryptFolderPayload(id, ownerId, { name, icon }, vaultKey);
  const res = await api("/api/folders", { method: "POST", cookie, body: { id, ...content } });
  return { id, content, res };
}

async function createEntry(cookie: string, ownerId: string, vaultKey: CryptoKey, payload: VaultPayload) {
  const id = newItemId();
  const encrypted = await encryptNewItem("entry", id, ownerId, payload, vaultKey);
  encrypted.rawKey.fill(0);
  const res = await api("/api/vault", {
    method: "POST",
    cookie,
    body: { id, ciphertext: encrypted.ciphertext, iv: encrypted.iv, wrappedKey: encrypted.wrappedKey },
  });
  expect(res.status).toBe(201);
  return { id, wrappedKey: encrypted.wrappedKey };
}

describe("encrypted password folders", () => {
  let alice: TestUser;
  let bob: TestUser;
  let owner: TestUser;
  let member: TestUser;
  let aliceKey: CryptoKey;
  let bobKey: CryptoKey;
  let ownerKey: CryptoKey;
  let memberKey: CryptoKey;

  beforeAll(async () => {
    alice = await registerVerifiedUser("folder-alice");
    bob = await registerVerifiedUser("folder-bob");
    owner = await registerVerifiedUser("folder-owner");
    member = await registerVerifiedUser("folder-member");
    aliceKey = await importAesKey(randomBytes(32));
    bobKey = await importAesKey(randomBytes(32));
    ownerKey = await importAesKey(randomBytes(32));
    memberKey = await importAesKey(randomBytes(32));
  });

  it("creates, lists, renames, and deletes an empty folder with encrypted metadata", async () => {
    const { id, res } = await createFolder(alice.cookie, alice.userId, aliceKey, "Work", "briefcase");
    expect(res.status).toBe(201);
    expect(res.json.folder.id).toBe(id);
    // The server response holds only encrypted fields, never the folder name or icon.
    expect(JSON.stringify(res.json)).not.toContain("Work");
    expect(JSON.stringify(res.json)).not.toContain("briefcase");
    expect(res.json.folder.name).toBeUndefined();
    expect(res.json.folder.icon).toBeUndefined();

    const list = await api("/api/folders", { cookie: alice.cookie });
    expect(list.status).toBe(200);
    expect(list.json.folders).toHaveLength(1);
    const decrypted = await decryptFolderPayload<{ name: string; icon: string }>(
      id,
      alice.userId,
      list.json.folders[0],
      aliceKey,
    );
    expect(decrypted).toEqual({ name: "Work", icon: "briefcase" });
    expect(toDecryptedFolder(list.json.folders[0], decrypted)?.name).toBe("Work");

    // Folder creation never creates credentials; the folder is empty.
    expect((await api("/api/vault", { cookie: alice.cookie })).json.entries).toHaveLength(0);

    // Rename the folder.
    const renamed = await encryptFolderPayload(id, alice.userId, { name: "Work & Projects", icon: "star" }, aliceKey);
    const patch = await api(`/api/folders/${id}`, { method: "PATCH", cookie: alice.cookie, body: renamed });
    expect(patch.status).toBe(200);
    const afterRename = await api("/api/folders", { cookie: alice.cookie });
    expect(
      await decryptFolderPayload(id, alice.userId, afterRename.json.folders[0], aliceKey),
    ).toEqual({ name: "Work & Projects", icon: "star" });
    expect((await api("/api/vault", { cookie: alice.cookie })).json.entries).toHaveLength(0);

    // Duplicate ids are rejected while the folder exists.
    const duplicate = await api("/api/folders", {
      method: "POST",
      cookie: alice.cookie,
      body: { id, ciphertext: renamed.ciphertext, iv: renamed.iv },
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.json.code).toBe("DUPLICATE_ID");

    // Invalid payloads are rejected.
    const badId = await api("/api/folders", {
      method: "POST",
      cookie: alice.cookie,
      body: { id: "not-a-uuid", ciphertext: renamed.ciphertext, iv: renamed.iv },
    });
    expect(badId.status).toBe(400);
    const badBody = await api(`/api/folders/${id}`, {
      method: "PATCH",
      cookie: alice.cookie,
      body: { ciphertext: "not base64!", iv: renamed.iv },
    });
    expect(badBody.status).toBe(400);

    // Delete the empty folder.
    const del = await api(`/api/folders/${id}`, { method: "DELETE", cookie: alice.cookie });
    expect(del.status).toBe(200);
    expect((await api("/api/folders", { cookie: alice.cookie })).json.folders).toHaveLength(0);
    expect((await api(`/api/folders/${id}`, { method: "DELETE", cookie: alice.cookie })).status).toBe(404);
    expect((await api("/api/vault", { cookie: alice.cookie })).json.entries).toHaveLength(0);
  });

  it("keeps folders private between accounts and rejects cross-account access", async () => {
    const a = await createFolder(alice.cookie, alice.userId, aliceKey, "Work", "briefcase");
    const b = await createFolder(bob.cookie, bob.userId, bobKey, "Banking", "credit-card");
    expect(a.res.status).toBe(201);
    expect(b.res.status).toBe(201);

    const listA = await api("/api/folders", { cookie: alice.cookie });
    const listB = await api("/api/folders", { cookie: bob.cookie });
    expect(listA.json.folders.map((f: { id: string }) => f.id)).toEqual([a.id]);
    expect(listB.json.folders.map((f: { id: string }) => f.id)).toEqual([b.id]);

    // Bob cannot see, rename, or delete Alice's folder: her id looks like it does not exist.
    expect(listB.json.folders.some((f: { id: string }) => f.id === a.id)).toBe(false);
    const spoof = await encryptFolderPayload(a.id, bob.userId, { name: "Stolen", icon: "key" }, bobKey);
    const renameByBob = await api(`/api/folders/${a.id}`, {
      method: "PATCH",
      cookie: bob.cookie,
      body: { ciphertext: spoof.ciphertext, iv: spoof.iv },
    });
    expect(renameByBob.status).toBe(404);
    expect((await api(`/api/folders/${a.id}`, { method: "DELETE", cookie: bob.cookie })).status).toBe(404);
    // Alice's folder is unchanged.
    const stillAlice = await api("/api/folders", { cookie: alice.cookie });
    expect(stillAlice.json.folders).toHaveLength(1);
    expect(await decryptFolderPayload(a.id, alice.userId, stillAlice.json.folders[0], aliceKey)).toEqual({
      name: "Work",
      icon: "briefcase",
    });

    // Even with Alice's ciphertext, another user's key and AAD cannot decrypt it.
    await expect(decryptFolderPayload(a.id, alice.userId, a.content, bobKey)).rejects.toThrow();
    await expect(decryptFolderPayload(a.id, bob.userId, a.content, aliceKey)).rejects.toThrow();
    expect(folderAad(a.id, alice.userId)).not.toBe(folderAad(a.id, bob.userId));

    // Folder endpoints require a session.
    expect((await api("/api/folders")).status).toBe(401);
    expect((await api("/api/folders", { method: "POST", body: {} })).status).toBe(401);
    expect((await api(`/api/folders/${a.id}`, { method: "PATCH", body: {} })).status).toBe(401);
    expect((await api(`/api/folders/${a.id}`, { method: "DELETE" })).status).toBe(401);

    // Clean up.
    expect((await api(`/api/folders/${a.id}`, { method: "DELETE", cookie: alice.cookie })).status).toBe(200);
    expect((await api(`/api/folders/${b.id}`, { method: "DELETE", cookie: bob.cookie })).status).toBe(200);
  });

  it("moves credentials between folders without duplicates and keeps legacy credentials in Uncategorized", async () => {
    const work = await createFolder(bob.cookie, bob.userId, bobKey, "Work", "briefcase");
    const banking = await createFolder(bob.cookie, bob.userId, bobKey, "Banking", "credit-card");
    expect(work.res.status).toBe(201);
    expect(banking.res.status).toBe(201);

    // Legacy credential: encrypted before folders existed, with only the old free-text folder field.
    const legacyPayload: VaultPayload = { ...entryPayload("Legacy login"), folder: "Personal" };
    const legacy = await createEntry(bob.cookie, bob.userId, bobKey, legacyPayload);

    // New credential created directly inside the Work folder.
    const first = await createEntry(bob.cookie, bob.userId, bobKey, entryPayload("Bank login", { folderId: work.id }));

    const initial = await api("/api/vault", { cookie: bob.cookie });
    expect(initial.json.entries).toHaveLength(2);
    const folderIds = [work.id, banking.id];

    // The legacy credential still decrypts unchanged and is Uncategorized (no folderId).
    const legacyDto = initial.json.entries.find((e: { id: string }) => e.id === legacy.id);
    const legacyDecrypted = await decryptOwnedItem<VaultPayload>("entry", legacy.id, bob.userId, legacyDto, bobKey);
    expect(legacyDecrypted.name).toBe("Legacy login");
    expect(legacyDecrypted.folder).toBe("Personal");
    expect(legacyDecrypted.folderId).toBeUndefined();
    expect(resolveEntryFolderId(legacyDecrypted.folderId, [{ id: work.id }, { id: banking.id }])).toBeNull();

    // The new credential resolves to Work.
    const firstDto = initial.json.entries.find((e: { id: string }) => e.id === first.id);
    const firstDecrypted = await decryptOwnedItem<VaultPayload>("entry", first.id, bob.userId, firstDto, bobKey);
    expect(firstDecrypted.folderId).toBe(work.id);
    expect(resolveEntryFolderId(firstDecrypted.folderId, [{ id: work.id }, { id: banking.id }])).toBe(work.id);

    // Move the credential from Work to Banking: update the same item in place.
    const movedContent = await encryptExistingItem(
      "entry",
      first.id,
      bob.userId,
      { ...firstDecrypted, folderId: banking.id },
      first.wrappedKey,
      bobKey,
    );
    const moveRes = await api(`/api/vault/${first.id}`, {
      method: "PATCH",
      cookie: bob.cookie,
      body: movedContent,
    });
    expect(moveRes.status).toBe(200);
    expect(moveRes.json.entry.id).toBe(first.id);
    expect(moveRes.json.entry.wrappedKey).toEqual(first.wrappedKey);

    // No duplicate: still two credentials, and the moved one is only in Banking.
    const afterMove = await api("/api/vault", { cookie: bob.cookie });
    expect(afterMove.json.entries).toHaveLength(2);
    const movedDto = afterMove.json.entries.find((e: { id: string }) => e.id === first.id);
    const movedDecrypted = await decryptOwnedItem<VaultPayload>("entry", first.id, bob.userId, movedDto, bobKey);
    expect(movedDecrypted.folderId).toBe(banking.id);
    expect(movedDecrypted.name).toBe("Bank login");
    expect(resolveEntryFolderId(movedDecrypted.folderId, folderIds.map((id) => ({ id })))).toBe(banking.id);
    expect(resolveEntryFolderId(movedDecrypted.folderId, [{ id: work.id }])).toBeNull();

    // Remove from folder: becomes Uncategorized.
    const clearedContent = await encryptExistingItem(
      "entry",
      first.id,
      bob.userId,
      { ...movedDecrypted, folderId: null },
      first.wrappedKey,
      bobKey,
    );
    expect(
      (await api(`/api/vault/${first.id}`, { method: "PATCH", cookie: bob.cookie, body: clearedContent })).status,
    ).toBe(200);
    const clearedDto = (await api("/api/vault", { cookie: bob.cookie })).json.entries.find(
      (e: { id: string }) => e.id === first.id,
    );
    const clearedDecrypted = await decryptOwnedItem<VaultPayload>("entry", first.id, bob.userId, clearedDto, bobKey);
    expect(clearedDecrypted.folderId).toBeNull();

    // Deleting a folder never deletes credentials. An entry whose folder is gone is Uncategorized.
    const orphanPayload = { ...clearedDecrypted, folderId: banking.id };
    const orphanContent = await encryptExistingItem(
      "entry",
      first.id,
      bob.userId,
      orphanPayload,
      first.wrappedKey,
      bobKey,
    );
    expect(
      (await api(`/api/vault/${first.id}`, { method: "PATCH", cookie: bob.cookie, body: orphanContent })).status,
    ).toBe(200);
    expect((await api(`/api/folders/${banking.id}`, { method: "DELETE", cookie: bob.cookie })).status).toBe(200);

    const remainingFolders = (await api("/api/folders", { cookie: bob.cookie })).json.folders.map(
      (f: { id: string }) => ({ id: f.id }),
    );
    expect(remainingFolders).toEqual([{ id: work.id }]);
    const afterFolderDelete = await api("/api/vault", { cookie: bob.cookie });
    expect(afterFolderDelete.json.entries).toHaveLength(2);
    const orphanDto = afterFolderDelete.json.entries.find((e: { id: string }) => e.id === first.id);
    const orphanDecrypted = await decryptOwnedItem<VaultPayload>("entry", first.id, bob.userId, orphanDto, bobKey);
    expect(orphanDecrypted.password).toBe("secret-password");
    expect(orphanDecrypted.folderId).toBe(banking.id);
    expect(resolveEntryFolderId(orphanDecrypted.folderId, remainingFolders)).toBeNull();

    // Legacy credential is still stored and decryptable after all folder changes.
    const legacyAfter = (await api("/api/vault", { cookie: bob.cookie })).json.entries.find(
      (e: { id: string }) => e.id === legacy.id,
    );
    expect(
      (await decryptOwnedItem<VaultPayload>("entry", legacy.id, bob.userId, legacyAfter, bobKey)).name,
    ).toBe("Legacy login");

    expect((await api(`/api/folders/${work.id}`, { method: "DELETE", cookie: bob.cookie })).status).toBe(200);
  });

  it("does not expose folders or folder contents to family owners or shared recipients", async () => {
    // Owner and member form a family.
    const fam = await api("/api/family", { method: "POST", cookie: owner.cookie, body: { name: "Folder Family" } });
    expect(fam.status).toBe(201);
    const invite = await api("/api/family/invites", { method: "POST", cookie: owner.cookie, body: {} });
    expect(invite.status).toBe(201);
    const token = new URL(invite.json.inviteUrl).searchParams.get("token") ?? "";
    const join = await api("/api/family/join", { method: "POST", cookie: member.cookie, body: { token } });
    expect(join.status).toBe(200);

    // Each side creates a private folder; the owner also puts a credential in their folder.
    const ownerFolder = await createFolder(owner.cookie, owner.userId, ownerKey, "Owner Banking", "credit-card");
    const memberFolder = await createFolder(member.cookie, member.userId, memberKey, "Member Work", "briefcase");
    expect(ownerFolder.res.status).toBe(201);
    expect(memberFolder.res.status).toBe(201);

    const entry = await createEntry(owner.cookie, owner.userId, ownerKey, entryPayload("Family Bank", { folderId: ownerFolder.id }));

    // The family owner cannot see, rename, or delete the member's folder, and vice versa.
    const ownerList = await api("/api/folders", { cookie: owner.cookie });
    const memberList = await api("/api/folders", { cookie: member.cookie });
    expect(ownerList.json.folders.map((f: { id: string }) => f.id)).toEqual([ownerFolder.id]);
    expect(memberList.json.folders.map((f: { id: string }) => f.id)).toEqual([memberFolder.id]);
    expect((await api(`/api/folders/${memberFolder.id}`, { method: "DELETE", cookie: owner.cookie })).status).toBe(404);
    expect((await api(`/api/folders/${ownerFolder.id}`, { method: "DELETE", cookie: member.cookie })).status).toBe(404);
    // The member cannot fetch the owner's credential directly either.
    expect((await api(`/api/vault/${entry.id}`, { cookie: member.cookie })).status).toBe(404);

    // Sharing the credential gives access to the credential only, not to the folder.
    const share = await api(`/api/vault/${entry.id}/shares`, {
      method: "PUT",
      cookie: owner.cookie,
      body: {
        ciphertext: randomBytes(80).toString("base64"),
        iv: randomBytes(12).toString("base64"),
        wrappedKey: makeEnvelope(),
        shares: [
          {
            recipientId: member.userId,
            envelope: {
              ephemeralPublicKey: await makeIdentityJwk(),
              salt: randomBytes(16).toString("base64"),
              iv: randomBytes(12).toString("base64"),
              ciphertext: randomBytes(48).toString("base64"),
            },
          },
        ],
      },
    });
    expect(share.status).toBe(200);

    const withMe = await api("/api/shares/with-me", { cookie: member.cookie });
    expect(withMe.status).toBe(200);
    expect(withMe.json.shares.map((s: { entryId: string }) => s.entryId)).toContain(entry.id);
    // The share payload contains no folder record or folder name, and the member's folder list did not change.
    expect(JSON.stringify(withMe.json)).not.toContain("Owner Banking");
    expect(withMe.json.folders).toBeUndefined();
    const memberFoldersAfterShare = await api("/api/folders", { cookie: member.cookie });
    expect(memberFoldersAfterShare.json.folders.map((f: { id: string }) => f.id)).toEqual([memberFolder.id]);
    // Deleting the owner's folder does not affect the member's folder or the member's vault.
    expect((await api(`/api/folders/${ownerFolder.id}`, { method: "DELETE", cookie: owner.cookie })).status).toBe(200);
    expect((await api("/api/folders", { cookie: member.cookie })).json.folders).toHaveLength(1);
    expect((await api("/api/vault", { cookie: member.cookie })).json.entries).toHaveLength(0);
    // The owner's credential still exists after its folder is gone.
    expect((await api("/api/vault", { cookie: owner.cookie })).json.entries).toHaveLength(1);
  });
});
