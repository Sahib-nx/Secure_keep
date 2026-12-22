import type { FolderRecord, SecureNoteRecord, VaultEntryRecord } from "./models";
import type { FolderDTO, SecureNoteDTO, VaultEntryDTO } from "@/lib/types";

export function vaultEntryDto(entry: VaultEntryRecord): VaultEntryDTO {
  return {
    id: entry._id,
    ciphertext: entry.ciphertext,
    iv: entry.iv,
    wrappedKey: { ciphertext: entry.wrappedKey.ciphertext, iv: entry.wrappedKey.iv },
    createdAt: new Date(entry.createdAt).toISOString(),
    updatedAt: new Date(entry.updatedAt).toISOString(),
  };
}

export function folderDto(folder: FolderRecord): FolderDTO {
  return {
    id: folder._id,
    ciphertext: folder.ciphertext,
    iv: folder.iv,
    createdAt: new Date(folder.createdAt).toISOString(),
    updatedAt: new Date(folder.updatedAt).toISOString(),
  };
}

export function noteDto(note: SecureNoteRecord): SecureNoteDTO {
  return {
    id: note._id,
    ciphertext: note.ciphertext,
    iv: note.iv,
    wrappedKey: { ciphertext: note.wrappedKey.ciphertext, iv: note.wrappedKey.iv },
    createdAt: new Date(note.createdAt).toISOString(),
    updatedAt: new Date(note.updatedAt).toISOString(),
  };
}
