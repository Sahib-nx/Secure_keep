import type { KeyEnvelopes, WrappedKey } from "@/lib/types";
import { decryptJson, decryptBytes, encryptBytes, encryptJson, importAesKey, unwrapRawKey, wrapRawKey } from "./aes";
import { bytesToBase64, randomBytes } from "./encoding";
import { exportIdentityPrivateJwk, generateIdentityKeyPair, importIdentityPrivateKey } from "./identity";

export const VAULT_KEY_AAD = "hearth:vault-key:v1";
export const IDENTITY_KEY_AAD = "hearth:identity-key:v1";
export const RECOVERY_BUNDLE_AAD = "hearth:recovery-bundle:v1";

export type Keyring = {
  vaultKey: CryptoKey;
  vaultKeyRaw: Uint8Array;
  identityPrivateKey: CryptoKey;
};

export type RecoveryBundle = {
  vaultKey: string;
  identityPrivateKeyJwk: JsonWebKey;
};

export async function unwrapKeyring(kek: CryptoKey, envelopes: KeyEnvelopes): Promise<Keyring> {
  const vaultKeyRaw = await unwrapRawKey(envelopes.vault, kek, VAULT_KEY_AAD);
  const vaultKey = await importAesKey(vaultKeyRaw);
  const bundle = await decryptJson<{ jwk: JsonWebKey }>(kek, envelopes.identity, IDENTITY_KEY_AAD);
  if (!bundle?.jwk) throw new Error("Invalid identity envelope");
  const identityPrivateKey = await importIdentityPrivateKey(bundle.jwk);
  return { vaultKey, vaultKeyRaw, identityPrivateKey };
}

export async function createKeyringMaterial(kek: CryptoKey): Promise<{
  vaultKey: CryptoKey;
  vaultKeyRaw: Uint8Array;
  identityPrivateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
  envelopes: KeyEnvelopes;
  recoveryBundle: RecoveryBundle;
}> {
  const identity = await generateIdentityKeyPair();
  const vaultKeyRaw = randomBytes(32);
  const vaultKey = await importAesKey(vaultKeyRaw);
  const envelopes: KeyEnvelopes = {
    vault: await wrapRawKey(vaultKeyRaw, kek, VAULT_KEY_AAD),
    identity: await encryptJson(kek, { jwk: identity.privateKeyJwk }, IDENTITY_KEY_AAD),
  };
  const recoveryBundle: RecoveryBundle = {
    vaultKey: bytesToBase64(vaultKeyRaw),
    identityPrivateKeyJwk: identity.privateKeyJwk,
  };
  return {
    vaultKey,
    vaultKeyRaw,
    identityPrivateKey: identity.privateKey,
    publicKeyJwk: identity.publicKeyJwk,
    privateKeyJwk: identity.privateKeyJwk,
    envelopes,
    recoveryBundle,
  };
}

/** Re-wraps the existing keys with a new KEK. Used for password changes and recovery. */
export async function rewrapKeyring(kek: CryptoKey, keyring: Keyring): Promise<KeyEnvelopes> {
  const privateKeyJwk = await exportIdentityPrivateJwk(keyring.identityPrivateKey);
  return {
    vault: await wrapRawKey(keyring.vaultKeyRaw, kek, VAULT_KEY_AAD),
    identity: await encryptJson(kek, { jwk: privateKeyJwk }, IDENTITY_KEY_AAD),
  };
}

export async function buildRecoveryBundle(keyring: Keyring): Promise<RecoveryBundle> {
  return {
    vaultKey: bytesToBase64(keyring.vaultKeyRaw),
    identityPrivateKeyJwk: await exportIdentityPrivateJwk(keyring.identityPrivateKey),
  };
}

export async function wrapRecoveryBundle(bundle: RecoveryBundle, recoveryKek: CryptoKey): Promise<WrappedKey> {
  return encryptBytes(recoveryKek, new TextEncoder().encode(JSON.stringify(bundle)), RECOVERY_BUNDLE_AAD);
}

export async function unwrapRecoveryBundle(
  wrapped: WrappedKey,
  recoveryKek: CryptoKey,
): Promise<{ bundle: RecoveryBundle; keyring: Keyring }> {
  const bundle = await decryptJson<RecoveryBundle>(recoveryKek, wrapped, RECOVERY_BUNDLE_AAD);
  const keyring = await keyringFromBundle(bundle);
  return { bundle, keyring };
}

/** Builds an in-memory keyring from a decrypted vault key bundle. */
export async function keyringFromBundle(bundle: RecoveryBundle): Promise<Keyring> {
  if (!bundle?.vaultKey || !bundle?.identityPrivateKeyJwk) throw new Error("Invalid recovery bundle");
  const vaultKeyRaw = decodeVaultKey(bundle.vaultKey);
  return {
    vaultKeyRaw,
    vaultKey: await importAesKey(vaultKeyRaw),
    identityPrivateKey: await importIdentityPrivateKey(bundle.identityPrivateKeyJwk),
  };
}

function decodeVaultKey(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  if (out.byteLength !== 32) throw new Error("Invalid vault key");
  return out;
}

// Re-export helpers that callers commonly need together.
export { decryptBytes, decryptJson, encryptBytes, encryptJson, importAesKey };
