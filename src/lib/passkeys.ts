"use client";

import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from "@simplewebauthn/browser";
import { apiFetch, ApiClientError } from "@/lib/api";
import { decryptJson, encryptJson, importAesKey } from "@/lib/crypto/aes";
import { base64ToBytes, bytesToBase64, randomBytes } from "@/lib/crypto/encoding";
import { buildRecoveryBundle, keyringFromBundle, type Keyring, type RecoveryBundle } from "@/lib/crypto/keyring";
import type { PasskeyInfo, PasskeyLoginResponse, WrappedKey } from "@/lib/types";

/**
 * Browser key protection for passkey vault unlock.
 *
 * A passkey proves who you are to the server. It does not decrypt the vault by
 * itself. When a passkey is created on a device, the browser makes a random
 * AES-256 device key and wraps a copy of the vault key bundle with it. The
 * server stores only the wrapped bundle.
 *
 * The device key is kept as a NON-EXTRACTABLE Web Crypto key in IndexedDB.
 * JavaScript cannot read its raw bytes, so an injected script cannot copy the
 * key out for offline use. This does NOT stop script running in the page from
 * using the key while the page is open (for example to decrypt a bundle the
 * user just fetched with a passkey), and it does not protect an unlocked vault
 * already in memory. It also does not replace CSP/XSS protection.
 *
 * Older builds stored the raw key in localStorage under the legacy prefix. That
 * format is still read once, then migrated into IndexedDB and deleted, so
 * existing passkeys keep working. If IndexedDB is unavailable (for example some
 * private browsing modes), the legacy format is used as a fallback.
 */
const LEGACY_STORAGE_PREFIX = "securekeep.passkey.";
const KEY_DB_NAME = "securekeep-keystore";
const KEY_STORE_NAME = "device-keys";
const KEY_DB_VERSION = 1;

function bundleAad(credentialId: string): string {
  return `hearth:passkey-bundle:v1:${credentialId}`;
}

export function supportsPasskeys(): boolean {
  return typeof window !== "undefined" && browserSupportsWebAuthn();
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(KEY_DB_NAME, KEY_DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KEY_STORE_NAME)) db.createObjectStore(KEY_STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open key storage"));
    request.onblocked = () => reject(new Error("Key storage is blocked"));
  });
}

async function idbGetDeviceKey(credentialId: string): Promise<CryptoKey | null> {
  const db = await openKeyDb();
  try {
    return await new Promise<CryptoKey | null>((resolve, reject) => {
      const tx = db.transaction(KEY_STORE_NAME, "readonly");
      const request = tx.objectStore(KEY_STORE_NAME).get(credentialId);
      request.onsuccess = () => {
        const value: unknown = request.result;
        resolve(value instanceof CryptoKey ? value : null);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not read key"));
    });
  } finally {
    db.close();
  }
}

async function idbPutDeviceKey(credentialId: string, key: CryptoKey): Promise<void> {
  const db = await openKeyDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(KEY_STORE_NAME, "readwrite");
      tx.objectStore(KEY_STORE_NAME).put(key, credentialId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not store key"));
      tx.onabort = () => reject(tx.error ?? new Error("Could not store key"));
    });
  } finally {
    db.close();
  }
}

async function idbDeleteDeviceKey(credentialId: string): Promise<void> {
  const db = await openKeyDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(KEY_STORE_NAME, "readwrite");
      tx.objectStore(KEY_STORE_NAME).delete(credentialId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete key"));
      tx.onabort = () => reject(tx.error ?? new Error("Could not delete key"));
    });
  } finally {
    db.close();
  }
}

function readLegacyDeviceKey(credentialId: string): Uint8Array | null {
  try {
    const value = window.localStorage.getItem(LEGACY_STORAGE_PREFIX + credentialId);
    if (!value) return null;
    const raw = base64ToBytes(value);
    return raw.byteLength === 32 ? raw : null;
  } catch {
    return null;
  }
}

function writeLegacyDeviceKey(credentialId: string, raw: Uint8Array): boolean {
  try {
    window.localStorage.setItem(LEGACY_STORAGE_PREFIX + credentialId, bytesToBase64(raw));
    return true;
  } catch {
    return false;
  }
}

function clearLegacyDeviceKey(credentialId: string): void {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_PREFIX + credentialId);
  } catch {
    // Storage may be unavailable. Nothing else to clean.
  }
}

/**
 * Creates a fresh non-extractable device key and stores it. Uses IndexedDB when
 * possible; falls back to the legacy localStorage form only if that fails.
 */
async function createAndStoreDeviceKey(credentialId: string): Promise<CryptoKey> {
  const raw = randomBytes(32);
  const key = await importAesKey(raw, ["encrypt", "decrypt"]);
  try {
    await idbPutDeviceKey(credentialId, key);
    raw.fill(0);
    return key;
  } catch {
    writeLegacyDeviceKey(credentialId, raw);
    raw.fill(0);
    return key;
  }
}

/**
 * Loads the device key for a passkey. A legacy localStorage key is imported as
 * a non-extractable key, moved into IndexedDB, and removed from localStorage.
 */
async function loadDeviceKey(credentialId: string): Promise<CryptoKey | null> {
  try {
    const stored = await idbGetDeviceKey(credentialId);
    if (stored) {
      // Clean up any leftover readable copy from an interrupted migration.
      clearLegacyDeviceKey(credentialId);
      return stored;
    }
  } catch {
    // Fall through to the legacy format.
  }
  const raw = readLegacyDeviceKey(credentialId);
  if (!raw) return null;
  try {
    const key = await importAesKey(raw, ["decrypt"]);
    try {
      await idbPutDeviceKey(credentialId, key);
      clearLegacyDeviceKey(credentialId);
    } catch {
      // Keep the legacy copy if IndexedDB cannot store CryptoKey objects.
    }
    return key;
  } finally {
    raw.fill(0);
  }
}

/** True when this browser holds a wrapping key for the passkey. */
export async function hasStoredDeviceKey(credentialId: string): Promise<boolean> {
  try {
    if (await idbGetDeviceKey(credentialId)) return true;
  } catch {
    // Check the legacy format below.
  }
  return readLegacyDeviceKey(credentialId) !== null;
}

/** Removes all local key material for a passkey (IndexedDB and legacy storage). */
export async function forgetStoredDeviceKey(credentialId: string): Promise<void> {
  try {
    await idbDeleteDeviceKey(credentialId);
  } catch {
    // Nothing stored, or storage unavailable.
  }
  clearLegacyDeviceKey(credentialId);
}

export function passkeyErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof WebAuthnError || (error instanceof Error && error.name === "WebAuthnError")) {
    if (error.name === "NotAllowedError" || error.name === "AbortError") {
      return "The passkey prompt was cancelled or timed out. Try again when you are ready.";
    }
    if (error.name === "InvalidStateError") {
      return "This device already has a passkey for Secure Keep.";
    }
    if (error.name === "SecurityError") {
      return "Passkeys need a secure connection (HTTPS or localhost). Open Secure Keep on the correct address and try again.";
    }
  }
  if (error instanceof Error && error.name === "NotAllowedError") {
    return "The passkey prompt was cancelled or timed out. Try again when you are ready.";
  }
  if (error instanceof Error && error.name === "InvalidStateError") {
    return "This device already has a passkey for Secure Keep.";
  }
  if (error instanceof Error && error.name === "SecurityError") {
    return "Passkeys need a secure connection (HTTPS or localhost). Open Secure Keep on the correct address and try again.";
  }
  if (error instanceof Error && error.message) return error.message;
  return "The passkey step did not finish. Please try again.";
}

/**
 * Registers a new passkey for the signed-in user and binds the vault key bundle
 * to this device. `currentAuthSecret` is derived from the account password in
 * the browser and never sent as plaintext; the server verifies it before
 * creating registration options.
 */
export async function registerPasskey(
  keyring: Keyring,
  currentAuthSecret: string,
  deviceName?: string,
): Promise<PasskeyInfo> {
  const options = await apiFetch<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
    "/api/passkeys/register/options",
    { method: "POST", body: { currentAuthSecret } },
  );
  const response = await startRegistration({ optionsJSON: options });
  const credentialId = response.id;

  const deviceKey = await createAndStoreDeviceKey(credentialId);
  const bundle = await buildRecoveryBundle(keyring);
  const wrappedBundle = await encryptJson(deviceKey, bundle, bundleAad(credentialId));

  try {
    const res = await apiFetch<{ passkey: PasskeyInfo }>("/api/passkeys/register/verify", {
      method: "POST",
      body: { response, wrappedBundle, deviceName },
    });
    return res.passkey;
  } catch (error) {
    await forgetStoredDeviceKey(credentialId);
    throw error;
  }
}

type PasskeyVerifyResponse =
  | {
      mfaRequired: true;
      challengeToken: string;
      passkey?: { id: string; credentialId: string; wrappedBundle: WrappedKey | null };
    }
  | (PasskeyLoginResponse & { mfaRequired?: false });

export type PasskeySignInResult =
  | {
      mfaRequired: true;
      challengeToken: string;
      credentialId: string;
      wrappedBundle: WrappedKey | null;
    }
  | {
      mfaRequired: false;
      data: PasskeyLoginResponse;
      /** Present only when this device holds the wrapping key for the passkey. */
      keyring: Keyring | null;
      credentialId: string;
    };

/**
 * Signs in with a passkey. The browser and operating system choose the local
 * verification method (fingerprint, face, screen lock, security key, or phone).
 * If this device does not hold the wrapping key, the session is created but the
 * vault stays locked until the user enters their password.
 */
export async function signInWithPasskey(): Promise<PasskeySignInResult> {
  const options = await apiFetch<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
    "/api/passkeys/login/options",
    { method: "POST", body: {} },
  );
  const response = await startAuthentication({ optionsJSON: options });
  const data = await apiFetch<PasskeyVerifyResponse>("/api/passkeys/login/verify", {
    method: "POST",
    body: { response },
  });

  const credentialId = response.id;
  if (data.mfaRequired) {
    // Two-factor is enabled for this account. Unlock only after the MFA step succeeds.
    return {
      mfaRequired: true,
      challengeToken: data.challengeToken,
      credentialId,
      wrappedBundle: data.passkey?.wrappedBundle ?? null,
    };
  }
  let keyring: Keyring | null = null;
  const wrapped = data.passkey?.wrappedBundle;
  if (wrapped) {
    keyring = await unlockPasskeyBundle(credentialId, wrapped);
  }
  return { mfaRequired: false, data, keyring, credentialId };
}

/** Unwraps a passkey's key bundle with this browser's device key, if it exists. */
export async function unlockPasskeyBundle(credentialId: string, wrapped: WrappedKey): Promise<Keyring | null> {
  let deviceKey: CryptoKey | null = null;
  try {
    deviceKey = await loadDeviceKey(credentialId);
  } catch {
    return null;
  }
  if (!deviceKey) return null;
  try {
    const bundle = await decryptJson<RecoveryBundle>(deviceKey, wrapped, bundleAad(credentialId));
    return await keyringFromBundle(bundle);
  } catch {
    return null;
  }
}
