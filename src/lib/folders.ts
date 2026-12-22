import { FOLDER_ICON_IDS, FOLDER_NAME_MAX, type FolderIconId } from "./constants";
import type { DecryptedFolder, DecryptedEntry, FolderDTO } from "./types";

/** Normalizes a folder name before it is encrypted. */
export function sanitizeFolderName(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, FOLDER_NAME_MAX);
}

/** Keeps only known icon keys so a decrypted payload cannot inject arbitrary values into the UI. */
export function normalizeFolderIcon(value: unknown): FolderIconId {
  return typeof value === "string" && (FOLDER_ICON_IDS as readonly string[]).includes(value)
    ? (value as FolderIconId)
    : "folder";
}

/** Turns a decrypted folder payload into a safe folder record. */
export function toDecryptedFolder(dto: FolderDTO, payload: unknown): DecryptedFolder | null {
  if (!payload || typeof payload !== "object") return null;
  const raw = payload as { name?: unknown; icon?: unknown };
  if (typeof raw.name !== "string") return null;
  const name = sanitizeFolderName(raw.name);
  if (!name) return null;
  return {
    id: dto.id,
    name,
    icon: normalizeFolderIcon(raw.icon),
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

/**
 * Returns the folder id to use for a credential. A folder that is missing from the
 * user's current folders (deleted elsewhere, or not yet loaded) counts as Uncategorized.
 */
export function resolveEntryFolderId(
  folderId: string | null | undefined,
  folders: readonly Pick<DecryptedFolder, "id">[],
): string | null {
  if (!folderId) return null;
  return folders.some((folder) => folder.id === folderId) ? folderId : null;
}

/** True when another folder already uses this name (case-insensitive). */
export function folderNameExists(
  folders: readonly Pick<DecryptedFolder, "id" | "name">[],
  name: string,
  ignoreId?: string,
): boolean {
  const key = sanitizeFolderName(name).toLowerCase();
  return folders.some((folder) => folder.id !== ignoreId && folder.name.toLowerCase() === key);
}

/** Counts credentials per resolved folder id. `null` is the Uncategorized count. */
export function countEntriesByFolder(
  entries: readonly Pick<DecryptedEntry, "folderId">[],
  folders: readonly Pick<DecryptedFolder, "id">[],
): { byFolder: Map<string, number>; uncategorized: number } {
  const byFolder = new Map<string, number>();
  let uncategorized = 0;
  for (const entry of entries) {
    const resolved = resolveEntryFolderId(entry.folderId, folders);
    if (resolved) byFolder.set(resolved, (byFolder.get(resolved) ?? 0) + 1);
    else uncategorized += 1;
  }
  return { byFolder, uncategorized };
}
