import type { WrappedKey } from "@/lib/types";
import { decryptJson, encryptJson, importAesKey, unwrapRawKey, wrapRawKey } from "./aes";
import { randomBytes } from "./encoding";

export type ItemKind = "entry" | "note";

const KIND_LABEL: Record<ItemKind, string> = { entry: "entry", note: "note" };

export function itemAad(kind: ItemKind, id: string, ownerId: string): string {
  return `hearth:${KIND_LABEL[kind]}:v1:${id}:${ownerId}`;
}

export function itemKeyAad(kind: ItemKind, id: string, ownerId: string): string {
  return `hearth:${KIND_LABEL[kind]}-key:v1:${id}:${ownerId}`;
}

export function newItemId(): string {
  return globalThis.crypto.randomUUID();
}

/** AAD for folder metadata. Binds the folder id and owner so ciphertext cannot be swapped. */
export function folderAad(id: string, ownerId: string): string {
  return `hearth:folder:v1:${id}:${ownerId}`;
}

/** Encrypts folder metadata (name and icon) with the owner's Vault Key. */
export async function encryptFolderPayload(
  id: string,
  ownerId: string,
  payload: unknown,
  vaultKey: CryptoKey,
): Promise<{ ciphertext: string; iv: string }> {
  return encryptJson(vaultKey, payload, folderAad(id, ownerId));
}

/** Decrypts folder metadata with the owner's Vault Key. */
export async function decryptFolderPayload<T>(
  id: string,
  ownerId: string,
  folder: { ciphertext: string; iv: string },
  vaultKey: CryptoKey,
): Promise<T> {
  return decryptJson<T>(vaultKey, { ciphertext: folder.ciphertext, iv: folder.iv }, folderAad(id, ownerId));
}

export type EncryptedItem = {
  ciphertext: string;
  iv: string;
  wrappedKey: WrappedKey;
};

/** Encrypts a new item with a fresh content key and wraps that key with the owner's Vault Key. */
export async function encryptNewItem(
  kind: ItemKind,
  id: string,
  ownerId: string,
  payload: unknown,
  vaultKey: CryptoKey,
): Promise<EncryptedItem & { rawKey: Uint8Array }> {
  const rawKey = randomBytes(32);
  const contentKey = await importAesKey(rawKey);
  const content = await encryptJson(contentKey, payload, itemAad(kind, id, ownerId));
  const wrappedKey = await wrapRawKey(rawKey, vaultKey, itemKeyAad(kind, id, ownerId));
  return { ...content, wrappedKey, rawKey };
}

/** Re-encrypts an existing item with its current content key. */
export async function encryptExistingItem(
  kind: ItemKind,
  id: string,
  ownerId: string,
  payload: unknown,
  wrappedKey: WrappedKey,
  vaultKey: CryptoKey,
): Promise<{ ciphertext: string; iv: string }> {
  const rawKey = await unwrapRawKey(wrappedKey, vaultKey, itemKeyAad(kind, id, ownerId));
  const contentKey = await importAesKey(rawKey);
  const content = await encryptJson(contentKey, payload, itemAad(kind, id, ownerId));
  rawKey.fill(0);
  return content;
}

export async function decryptOwnedItem<T>(
  kind: ItemKind,
  id: string,
  ownerId: string,
  item: { ciphertext: string; iv: string; wrappedKey: WrappedKey },
  vaultKey: CryptoKey,
): Promise<T> {
  const rawKey = await unwrapRawKey(item.wrappedKey, vaultKey, itemKeyAad(kind, id, ownerId));
  const contentKey = await importAesKey(rawKey);
  const payload = await decryptJson<T>(contentKey, { ciphertext: item.ciphertext, iv: item.iv }, itemAad(kind, id, ownerId));
  rawKey.fill(0);
  return payload;
}

/** Decrypts shared item content once the recipient has unwrapped the content key. */
export async function decryptItemWithRawKey<T>(
  kind: ItemKind,
  id: string,
  ownerId: string,
  cipher: { ciphertext: string; iv: string },
  rawKey: Uint8Array,
): Promise<T> {
  const contentKey = await importAesKey(rawKey);
  return decryptJson<T>(contentKey, cipher, itemAad(kind, id, ownerId));
}
