"use client";

import * as React from "react";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api";
import { encryptJson, importAesKey } from "@/lib/crypto/aes";
import { randomBytes } from "@/lib/crypto/encoding";
import { wrapShareKey } from "@/lib/crypto/identity";
import {
  itemAad,
  itemKeyAad,
  encryptNewItem,
  encryptExistingItem,
  decryptOwnedItem,
  decryptItemWithRawKey,
  newItemId,
  encryptFolderPayload,
  decryptFolderPayload,
} from "@/lib/crypto/vault";
import { normalizeFolderIcon, sanitizeFolderName, toDecryptedFolder, resolveEntryFolderId } from "@/lib/folders";
import { useAuth } from "@/components/auth-provider";
import type { BackupEntry, BackupNote } from "@/lib/crypto/backup";
import type {
  DecryptedEntry,
  DecryptedFolder,
  DecryptedNote,
  DecryptedSharedEntry,
  FamilyInfo,
  FolderDTO,
  FolderPayload,
  NotePayload,
  SecureNoteDTO,
  SharedByMeEntry,
  SharedWithMeDTO,
  VaultEntryDTO,
  VaultPayload,
  WrappedKey,
} from "@/lib/types";

type VaultContextValue = {
  loading: boolean;
  error: string | null;
  entries: DecryptedEntry[];
  folders: DecryptedFolder[];
  notes: DecryptedNote[];
  sharedWithMe: DecryptedSharedEntry[];
  sharedByMe: SharedByMeEntry[];
  family: FamilyInfo | null;
  refreshAll: (silent?: boolean) => Promise<void>;
  refreshFamily: () => Promise<void>;
  createEntry: (payload: VaultPayload) => Promise<DecryptedEntry>;
  updateEntry: (id: string, payload: VaultPayload) => Promise<DecryptedEntry>;
  deleteEntry: (id: string) => Promise<void>;
  createFolder: (name: string, icon: string) => Promise<DecryptedFolder>;
  updateFolder: (id: string, name: string, icon: string) => Promise<DecryptedFolder>;
  deleteFolder: (id: string) => Promise<void>;
  moveEntry: (entryId: string, folderId: string | null) => Promise<DecryptedEntry>;
  shareEntry: (entryId: string, recipientIds: string[]) => Promise<void>;
  createNote: (payload: NotePayload) => Promise<DecryptedNote>;
  updateNote: (id: string, payload: NotePayload) => Promise<DecryptedNote>;
  deleteNote: (id: string) => Promise<void>;
  importBackup: (entries: BackupEntry[], notes: BackupNote[]) => Promise<{ entries: number; notes: number }>;
};

const VaultContext = React.createContext<VaultContextValue | null>(null);

function entryPayload(entry: DecryptedEntry): VaultPayload {
  return {
    name: entry.name,
    url: entry.url,
    username: entry.username,
    password: entry.password,
    notes: entry.notes,
    folderId: entry.folderId ?? null,
    tags: entry.tags,
    favorite: entry.favorite,
  };
}

function notePayload(note: DecryptedNote): NotePayload {
  return {
    title: note.title,
    content: note.content,
    category: note.category,
    tags: note.tags,
    favorite: note.favorite,
  };
}

function normalizeEntryPayload(input: Partial<BackupEntry>): VaultPayload {
  return {
    name: (input.name ?? "").trim().slice(0, 200),
    url: (input.url ?? "").trim().slice(0, 2048),
    username: (input.username ?? "").trim().slice(0, 500),
    password: input.password ?? "",
    notes: (input.notes ?? "").slice(0, 20000),
    // Imported items start in Uncategorized. Folders are encrypted records and are not recreated from backup names.
    folderId: null,
    tags: Array.isArray(input.tags) ? input.tags.slice(0, 12) : [],
    favorite: Boolean(input.favorite),
  };
}

function normalizeNotePayload(input: Partial<BackupNote>): NotePayload {
  return {
    title: (input.title ?? "Imported note").trim().slice(0, 200),
    content: (input.content ?? "").slice(0, 100000),
    category: (input.category ?? "Other").slice(0, 60) || "Other",
    tags: Array.isArray(input.tags) ? input.tags.slice(0, 12) : [],
    favorite: Boolean(input.favorite),
  };
}

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const { user, keyring, lock } = useAuth();
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [entries, setEntries] = React.useState<DecryptedEntry[]>([]);
  const [folders, setFolders] = React.useState<DecryptedFolder[]>([]);
  const [notes, setNotes] = React.useState<DecryptedNote[]>([]);
  const [sharedWithMe, setSharedWithMe] = React.useState<DecryptedSharedEntry[]>([]);
  const [sharedByMe, setSharedByMe] = React.useState<SharedByMeEntry[]>([]);
  const [family, setFamily] = React.useState<FamilyInfo | null>(null);

  const load = React.useCallback(
    async (silent = false) => {
      if (!user || !keyring) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [vaultRes, foldersRes, notesRes, withMeRes, byMeRes, familyRes] = await Promise.all([
          apiFetch<{ entries: VaultEntryDTO[] }>("/api/vault"),
          apiFetch<{ folders: FolderDTO[] }>("/api/folders"),
          apiFetch<{ notes: SecureNoteDTO[] }>("/api/notes"),
          apiFetch<{ shares: SharedWithMeDTO[] }>("/api/shares/with-me"),
          apiFetch<{ shared: SharedByMeEntry[] }>("/api/shares/by-me"),
          apiFetch<FamilyInfo>("/api/family"),
        ]);

        const [entryResults, folderResults, noteResults, sharedResults] = await Promise.all([
          Promise.allSettled(
            vaultRes.entries.map(async (dto) => {
              const payload = await decryptOwnedItem<VaultPayload>("entry", dto.id, user.id, dto, keyring.vaultKey);
              return {
                ...payload,
                id: dto.id,
                createdAt: dto.createdAt,
                updatedAt: dto.updatedAt,
                wrappedKey: dto.wrappedKey,
              } satisfies DecryptedEntry;
            }),
          ),
          Promise.allSettled(
            foldersRes.folders.map(async (dto) => {
              const payload = await decryptFolderPayload<FolderPayload>(dto.id, user.id, dto, keyring.vaultKey);
              return toDecryptedFolder(dto, payload);
            }),
          ),
          Promise.allSettled(
            notesRes.notes.map(async (dto) => {
              const payload = await decryptOwnedItem<NotePayload>("note", dto.id, user.id, dto, keyring.vaultKey);
              return {
                ...payload,
                id: dto.id,
                createdAt: dto.createdAt,
                updatedAt: dto.updatedAt,
                wrappedKey: dto.wrappedKey,
              } satisfies DecryptedNote;
            }),
          ),
          Promise.allSettled(
            withMeRes.shares.map(async (dto) => {
              const raw = await unwrapSharedKey(dto, user.id, keyring.identityPrivateKey);
              try {
                const payload = await decryptItemWithRawKey<VaultPayload>(
                  "entry",
                  dto.entryId,
                  dto.owner.id,
                  { ciphertext: dto.ciphertext, iv: dto.iv },
                  raw,
                );
                return {
                  ...payload,
                  shareId: dto.shareId,
                  entryId: dto.entryId,
                  ownerId: dto.owner.id,
                  ownerName: dto.owner.name,
                  sharedAt: dto.sharedAt,
                  updatedAt: dto.updatedAt,
                } satisfies DecryptedSharedEntry;
              } finally {
                raw.fill(0);
              }
            }),
          ),
        ]);

        const nextEntries = entryResults
          .filter((r): r is PromiseFulfilledResult<DecryptedEntry> => r.status === "fulfilled")
          .map((r) => r.value);
        const nextFolders = folderResults
          .filter((r): r is PromiseFulfilledResult<DecryptedFolder | null> => r.status === "fulfilled")
          .map((r) => r.value)
          .filter((f): f is DecryptedFolder => f !== null)
          .sort((a, b) => a.name.localeCompare(b.name));
        const nextNotes = noteResults
          .filter((r): r is PromiseFulfilledResult<DecryptedNote> => r.status === "fulfilled")
          .map((r) => r.value);
        const nextShared = sharedResults
          .filter((r): r is PromiseFulfilledResult<DecryptedSharedEntry> => r.status === "fulfilled")
          .map((r) => r.value);

        const failed =
          entryResults.length +
          folderResults.length +
          noteResults.length +
          sharedResults.length -
          nextEntries.length -
          nextFolders.length -
          nextNotes.length -
          nextShared.length;
        if (failed > 0) setError(`${failed} item${failed === 1 ? "" : "s"} could not be decrypted with your current keys.`);

        setEntries(nextEntries);
        setFolders(nextFolders);
        setNotes(nextNotes);
        setSharedWithMe(nextShared);
        setSharedByMe(byMeRes.shared);
        setFamily(familyRes);
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          lock();
          return;
        }
        setError(getErrorMessage(err, "Could not load your vault. Check your connection and try again."));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, keyring, lock],
  );

  React.useEffect(() => {
    void load();
  }, [load]);

  const refreshAll = React.useCallback(async (silent = false) => load(silent), [load]);

  const refreshFamily = React.useCallback(async () => {
    try {
      const data = await apiFetch<FamilyInfo>("/api/family");
      setFamily(data);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) lock();
      else throw err;
    }
  }, [lock]);

  const requireContext = () => {
    if (!user || !keyring) throw new Error("Your vault is locked.");
    return { user, keyring };
  };

  const createEntry = React.useCallback(
    async (payload: VaultPayload): Promise<DecryptedEntry> => {
      const { user: u, keyring: k } = requireContext();
      const id = newItemId();
      const encrypted = await encryptNewItem("entry", id, u.id, payload, k.vaultKey);
      encrypted.rawKey.fill(0);
      const res = await apiFetch<{ entry: VaultEntryDTO }>("/api/vault", {
        method: "POST",
        body: { id, ciphertext: encrypted.ciphertext, iv: encrypted.iv, wrappedKey: encrypted.wrappedKey },
      });
      const created: DecryptedEntry = {
        ...payload,
        id,
        createdAt: res.entry.createdAt,
        updatedAt: res.entry.updatedAt,
        wrappedKey: res.entry.wrappedKey,
      };
      setEntries((prev) => [created, ...prev]);
      return created;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, keyring],
  );

  const updateEntry = React.useCallback(
    async (id: string, payload: VaultPayload): Promise<DecryptedEntry> => {
      const { user: u, keyring: k } = requireContext();
      const existing = entries.find((e) => e.id === id);
      if (!existing) throw new Error("Credential not found in your vault.");
      const content = await encryptExistingItem("entry", id, u.id, payload, existing.wrappedKey, k.vaultKey);
      const res = await apiFetch<{ entry: VaultEntryDTO }>(`/api/vault/${id}`, {
        method: "PATCH",
        body: content,
      });
      const updated: DecryptedEntry = {
        ...payload,
        id,
        createdAt: existing.createdAt,
        updatedAt: res.entry.updatedAt,
        wrappedKey: existing.wrappedKey,
      };
      setEntries((prev) => prev.map((e) => (e.id === id ? updated : e)));
      return updated;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, keyring, entries],
  );

  const deleteEntry = React.useCallback(async (id: string) => {
    await apiFetch(`/api/vault/${id}`, { method: "DELETE" });
    setEntries((prev) => prev.filter((e) => e.id !== id));
    setSharedByMe((prev) => prev.filter((s) => s.entryId !== id));
  }, []);

  const createFolder = React.useCallback(
    async (name: string, icon: string): Promise<DecryptedFolder> => {
      const { user: u, keyring: k } = requireContext();
      const cleanName = sanitizeFolderName(name);
      if (!cleanName) throw new Error("Enter a folder name.");
      const id = newItemId();
      const payload: FolderPayload = { name: cleanName, icon: normalizeFolderIcon(icon) };
      const content = await encryptFolderPayload(id, u.id, payload, k.vaultKey);
      const res = await apiFetch<{ folder: FolderDTO }>("/api/folders", {
        method: "POST",
        body: { id, ciphertext: content.ciphertext, iv: content.iv },
      });
      const created: DecryptedFolder = {
        id,
        name: payload.name,
        icon: payload.icon,
        createdAt: res.folder.createdAt,
        updatedAt: res.folder.updatedAt,
      };
      setFolders((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      return created;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, keyring],
  );

  const updateFolder = React.useCallback(
    async (id: string, name: string, icon: string): Promise<DecryptedFolder> => {
      const { user: u, keyring: k } = requireContext();
      const cleanName = sanitizeFolderName(name);
      if (!cleanName) throw new Error("Enter a folder name.");
      const existing = folders.find((f) => f.id === id);
      if (!existing) throw new Error("Folder not found.");
      const payload: FolderPayload = { name: cleanName, icon: normalizeFolderIcon(icon) };
      const content = await encryptFolderPayload(id, u.id, payload, k.vaultKey);
      const res = await apiFetch<{ folder: FolderDTO }>(`/api/folders/${id}`, {
        method: "PATCH",
        body: { ciphertext: content.ciphertext, iv: content.iv },
      });
      const updated: DecryptedFolder = {
        ...existing,
        name: payload.name,
        icon: payload.icon,
        updatedAt: res.folder.updatedAt,
      };
      setFolders((prev) => prev.map((f) => (f.id === id ? updated : f)).sort((a, b) => a.name.localeCompare(b.name)));
      return updated;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, keyring, folders],
  );

  const deleteFolder = React.useCallback(
    async (id: string): Promise<void> => {
      await apiFetch(`/api/folders/${id}`, { method: "DELETE" });
      // Credentials are never deleted with a folder. Each one is re-saved in place as Uncategorized.
      // If one update fails, its missing folder id still counts as Uncategorized on screen.
      const affected = entries.filter((e) => resolveEntryFolderId(e.folderId, [{ id }]) === id);
      for (const entry of affected) {
        try {
          await updateEntry(entry.id, { ...entryPayload(entry), folderId: null });
        } catch {
          // Leave the credential untouched. It stays safely stored.
        }
      }
      setFolders((prev) => prev.filter((f) => f.id !== id));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, updateEntry],
  );

  const moveEntry = React.useCallback(
    async (entryId: string, folderId: string | null): Promise<DecryptedEntry> => {
      const entry = entries.find((e) => e.id === entryId);
      if (!entry) throw new Error("Credential not found in your vault.");
      if (folderId !== null && !folders.some((f) => f.id === folderId)) {
        throw new Error("Folder not found. Refresh and try again.");
      }
      const current = resolveEntryFolderId(entry.folderId, folders);
      if (current === folderId) return entry;
      // Re-save the same encrypted credential in place. No new item is created, so no duplicate.
      return updateEntry(entryId, { ...entryPayload(entry), folderId });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, folders, updateEntry],
  );

  const shareEntry = React.useCallback(
    async (entryId: string, recipientIds: string[]) => {
      const { user: u, keyring: k } = requireContext();
      const entry = entries.find((e) => e.id === entryId);
      if (!entry) throw new Error("Credential not found in your vault.");
      const uniqueIds = Array.from(new Set(recipientIds));
      const members = family?.members ?? [];
      if (uniqueIds.length > 0 && (!family || !family.family)) {
        throw new Error("Create or join a family before sharing credentials.");
      }
      const newKeyRaw = randomBytes(32);
      try {
        const contentKey = await importAesKey(newKeyRaw);
        // Folders are private. A shared copy never carries the owner's folder id.
        const content = await encryptJson(
          contentKey,
          { ...entryPayload(entry), folderId: null },
          itemAad("entry", entryId, u.id),
        );
        const aad = itemKeyAad("entry", entryId, u.id);
        // Wrap the new item key with the owner's Vault Key.
        const { wrapRawKey } = await import("@/lib/crypto/aes");
        const wrappedKey: WrappedKey = await wrapRawKey(newKeyRaw, k.vaultKey, aad);
        const shares = [];
        for (const recipientId of uniqueIds) {
          const member = members.find((m) => m.userId === recipientId);
          if (!member) throw new Error("One or more recipients are not in your family.");
          const envelope = await wrapShareKey(newKeyRaw, member.publicKeyJwk, {
            entryId,
            ownerId: u.id,
            recipientId,
          });
          shares.push({ recipientId, envelope });
        }
        await apiFetch(`/api/vault/${entryId}/shares`, {
          method: "PUT",
          body: { ciphertext: content.ciphertext, iv: content.iv, wrappedKey, shares },
        });
      } finally {
        newKeyRaw.fill(0);
      }
      await load(true);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, keyring, entries, family, load],
  );

  const createNote = React.useCallback(
    async (payload: NotePayload): Promise<DecryptedNote> => {
      const { user: u, keyring: k } = requireContext();
      const id = newItemId();
      const encrypted = await encryptNewItem("note", id, u.id, payload, k.vaultKey);
      encrypted.rawKey.fill(0);
      const res = await apiFetch<{ note: SecureNoteDTO }>("/api/notes", {
        method: "POST",
        body: { id, ciphertext: encrypted.ciphertext, iv: encrypted.iv, wrappedKey: encrypted.wrappedKey },
      });
      const created: DecryptedNote = {
        ...payload,
        id,
        createdAt: res.note.createdAt,
        updatedAt: res.note.updatedAt,
        wrappedKey: res.note.wrappedKey,
      };
      setNotes((prev) => [created, ...prev]);
      return created;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, keyring],
  );

  const updateNote = React.useCallback(
    async (id: string, payload: NotePayload): Promise<DecryptedNote> => {
      const { user: u, keyring: k } = requireContext();
      const existing = notes.find((n) => n.id === id);
      if (!existing) throw new Error("Note not found.");
      const content = await encryptExistingItem("note", id, u.id, payload, existing.wrappedKey, k.vaultKey);
      const res = await apiFetch<{ note: SecureNoteDTO }>(`/api/notes/${id}`, {
        method: "PATCH",
        body: content,
      });
      const updated: DecryptedNote = {
        ...payload,
        id,
        createdAt: existing.createdAt,
        updatedAt: res.note.updatedAt,
        wrappedKey: existing.wrappedKey,
      };
      setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
      return updated;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, keyring, notes],
  );

  const deleteNote = React.useCallback(async (id: string) => {
    await apiFetch(`/api/notes/${id}`, { method: "DELETE" });
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const importBackup = React.useCallback(
    async (backupEntries: BackupEntry[], backupNotes: BackupNote[]) => {
      const { user: u, keyring: k } = requireContext();
      let entryCount = 0;
      let noteCount = 0;
      try {
        for (const raw of backupEntries) {
          const payload = normalizeEntryPayload(raw);
          const id = newItemId();
          const encrypted = await encryptNewItem("entry", id, u.id, payload, k.vaultKey);
          encrypted.rawKey.fill(0);
          await apiFetch("/api/vault", {
            method: "POST",
            body: { id, ciphertext: encrypted.ciphertext, iv: encrypted.iv, wrappedKey: encrypted.wrappedKey },
          });
          entryCount += 1;
        }
        for (const raw of backupNotes) {
          const payload = normalizeNotePayload(raw);
          const id = newItemId();
          const encrypted = await encryptNewItem("note", id, u.id, payload, k.vaultKey);
          encrypted.rawKey.fill(0);
          await apiFetch("/api/notes", {
            method: "POST",
            body: { id, ciphertext: encrypted.ciphertext, iv: encrypted.iv, wrappedKey: encrypted.wrappedKey },
          });
          noteCount += 1;
        }
      } finally {
        await load(true);
      }
      return { entries: entryCount, notes: noteCount };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, keyring, load],
  );

  const value = React.useMemo<VaultContextValue>(
    () => ({
      loading,
      error,
      entries,
      folders,
      notes,
      sharedWithMe,
      sharedByMe,
      family,
      refreshAll,
      refreshFamily,
      createEntry,
      updateEntry,
      deleteEntry,
      createFolder,
      updateFolder,
      deleteFolder,
      moveEntry,
      shareEntry,
      createNote,
      updateNote,
      deleteNote,
      importBackup,
    }),
    [
      loading,
      error,
      entries,
      folders,
      notes,
      sharedWithMe,
      sharedByMe,
      family,
      refreshAll,
      refreshFamily,
      createEntry,
      updateEntry,
      deleteEntry,
      createFolder,
      updateFolder,
      deleteFolder,
      moveEntry,
      shareEntry,
      createNote,
      updateNote,
      deleteNote,
      importBackup,
    ],
  );

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

async function unwrapSharedKey(
  dto: SharedWithMeDTO,
  recipientId: string,
  identityPrivateKey: CryptoKey,
): Promise<Uint8Array> {
  const { unwrapShareKey } = await import("@/lib/crypto/identity");
  return unwrapShareKey(dto.envelope, identityPrivateKey, {
    entryId: dto.entryId,
    ownerId: dto.owner.id,
    recipientId,
  });
}

export function useVault(): VaultContextValue {
  const ctx = React.useContext(VaultContext);
  if (!ctx) throw new Error("useVault must be used inside VaultProvider");
  return ctx;
}
