import { describe, expect, it } from "vitest";
import { SoftAuthenticator } from "./helpers/soft-authenticator";
import { api, BASE_URL, makeEnvelope, ORIGIN, registerVerifiedUser, type TestUser } from "./helpers/api";
import { base64ToBytes, bytesToBase64 } from "@/lib/crypto/encoding";
import { derivePasswordKeys, generateKdfParams } from "@/lib/crypto/kdf";
import {
  buildRecoveryBundle,
  createKeyringMaterial,
  keyringFromBundle,
  rewrapKeyring,
  unwrapKeyring,
  unwrapRecoveryBundle,
  wrapRecoveryBundle,
  type Keyring,
} from "@/lib/crypto/keyring";
import {
  generateRecoveryCode,
  recoveryKekFor,
  recoveryVerifierFor,
} from "@/lib/crypto/recovery";
import { exportIdentityPrivateJwk } from "@/lib/crypto/identity";
import { randomBytes } from "node:crypto";

const RP_ID = new URL(BASE_URL).hostname;

describe("recovery: restores the existing vault key and rotates the recovery code", () => {
  it("unwraps the same vault key, replaces the recovery code and removes old passkeys", async () => {
    const email = `recover-${randomBytes(6).toString("hex")}@example.com`;
    const oldCode = generateRecoveryCode();
    const oldVerifier = await recoveryVerifierFor(oldCode);
    const oldCodeKek = await recoveryKekFor(oldCode);
    const oldPassword = "correct horse staple";
    const oldKdf = generateKdfParams();
    const { authSecret: oldAuthSecret, kek: oldKek } = await derivePasswordKeys(oldPassword, oldKdf);
    const material = await createKeyringMaterial(oldKek);
    const keyring: Keyring = {
      vaultKey: material.vaultKey,
      vaultKeyRaw: material.vaultKeyRaw,
      identityPrivateKey: material.identityPrivateKey,
    };
    const wrappedRecoveryBundle = await wrapRecoveryBundle(material.recoveryBundle, oldCodeKek);
    const originalVaultKeyB64 = bytesToBase64(material.vaultKeyRaw);

    // 1. Create and verify the account with real client-side envelopes.
    const reg = await api("/api/auth/register", {
      method: "POST",
      body: {
        name: "Recovery Tester",
        email,
        authSecret: oldAuthSecret,
        kdf: oldKdf,
        publicKeyJwk: material.publicKeyJwk,
        wrappedVaultKey: material.envelopes.vault,
        wrappedIdentityKey: material.envelopes.identity,
        wrappedRecoveryBundle,
        recoveryVerifier: oldVerifier,
      },
    });
    expect(reg.status).toBe(201);
    const token = new URL(reg.json.verificationUrl).searchParams.get("token") ?? "";
    expect((await api("/api/auth/verify-email", { method: "POST", body: { token } })).status).toBe(200);

    const loginOld = await api("/api/auth/login", { method: "POST", body: { email, authSecret: oldAuthSecret } });
    expect(loginOld.status).toBe(200);
    const cookie: string = loginOld.cookie!;

    // 1b. Join a family group before recovery. Recovery must keep the membership
    // and the same identity key, because shares are encrypted to that identity key.
    const owner = await registerVerifiedUser("recover-owner");
    const familyCreate = await api("/api/family", { method: "POST", cookie: owner.cookie, body: { name: "Recovery Family" } });
    expect(familyCreate.status).toBe(201);
    const familyId: string = familyCreate.json.familyId;
    const inviteRes = await api("/api/family/invites", { method: "POST", cookie: owner.cookie, body: {} });
    expect(inviteRes.status).toBe(201);
    const inviteToken = new URL(inviteRes.json.inviteUrl).searchParams.get("token") ?? "";
    const joinRes = await api("/api/family/join", { method: "POST", cookie, body: { token: inviteToken } });
    expect(joinRes.status).toBe(200);

    // 2. Register a passkey that will be lost before recovery.
    const authenticator = await SoftAuthenticator.create();
    const regOptions = await api("/api/passkeys/register/options", { method: "POST", body: { currentAuthSecret: oldAuthSecret }, cookie });
    expect(regOptions.status).toBe(200);
    const regResponse = await authenticator.registrationResponse({
      challenge: regOptions.json.challenge,
      origin: ORIGIN,
      rpId: regOptions.json.rp.id,
    });
    const regVerify = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie,
      body: { response: regResponse, wrappedBundle: makeEnvelope(), deviceName: "Lost phone" },
    });
    expect(regVerify.status).toBe(201);

    // 3. Start recovery: fetch the bundle and unwrap it with the recovery code.
    const envRes = await api(`/api/auth/recovery?email=${encodeURIComponent(email)}`);
    expect(envRes.status).toBe(200);
    const { keyring: recoveredKeyring } = await unwrapRecoveryBundle(envRes.json.wrappedRecoveryBundle, oldCodeKek);
    expect(bytesToBase64(recoveredKeyring.vaultKeyRaw)).toBe(originalVaultKeyB64);
    expect(recoveredKeyring.vaultKeyRaw).toEqual(material.vaultKeyRaw);

    // 4. Re-wrap the same vault key with a new password and rotate the recovery code.
    const newPassword = "a brand new long phrase";
    const newKdf = generateKdfParams();
    const { authSecret: newAuthSecret, kek: newKek } = await derivePasswordKeys(newPassword, newKdf);
    const newEnvelopes = await rewrapKeyring(newKek, recoveredKeyring);
    const newCode = generateRecoveryCode();
    const newCodeKek = await recoveryKekFor(newCode);
    const newWrappedBundle = await wrapRecoveryBundle(await buildRecoveryBundle(recoveredKeyring), newCodeKek);
    const newVerifier = await recoveryVerifierFor(newCode);

    const recover = await api("/api/auth/recover", {
      method: "POST",
      body: {
        email,
        recoveryVerifier: oldVerifier,
        newAuthSecret,
        newKdf,
        wrappedVaultKey: newEnvelopes.vault,
        wrappedIdentityKey: newEnvelopes.identity,
        newRecoveryVerifier: newVerifier,
        wrappedRecoveryBundle: newWrappedBundle,
      },
    });
    expect(recover.status).toBe(200);

    // 5. The old password and old sessions no longer work.
    const oldLogin = await api("/api/auth/login", { method: "POST", body: { email, authSecret: oldAuthSecret } });
    expect(oldLogin.status).toBe(401);
    expect((await api("/api/auth/me", { cookie })).status).toBe(401);

    // 6. The new password unlocks the SAME vault key and identity key.
    const newLogin = await api("/api/auth/login", { method: "POST", body: { email, authSecret: newAuthSecret } });
    expect(newLogin.status).toBe(200);
    const unlocked = await unwrapKeyring(newKek, newLogin.json.envelopes);
    expect(bytesToBase64(unlocked.vaultKeyRaw)).toBe(originalVaultKeyB64);
    expect(newLogin.json.envelopes.vault).toEqual(newEnvelopes.vault);

    // 6b. The identity private key is unchanged, so existing family shares still open.
    const unlockedIdentity = await exportIdentityPrivateJwk(unlocked.identityPrivateKey);
    expect(unlockedIdentity.d).toBe(material.privateKeyJwk.d);

    // 6c. Family membership survived recovery.
    const familyAfter = await api("/api/family", { cookie: newLogin.cookie });
    expect(familyAfter.status).toBe(200);
    expect(familyAfter.json.family.id).toBe(familyId);
    expect(familyAfter.json.role).toBe("member");
    const selfMember = familyAfter.json.members.find(
      (m: { userId: string }) => m.userId === newLogin.json.user.id,
    );
    expect(selfMember).toBeTruthy();
    expect(selfMember.publicKeyJwk.x).toBe(material.publicKeyJwk.x);
    expect(selfMember.publicKeyJwk.y).toBe(material.publicKeyJwk.y);

    // 7. The old recovery code no longer opens the rotated bundle.
    const rotatedEnv = await api(`/api/auth/recovery?email=${encodeURIComponent(email)}`);
    await expect(unwrapRecoveryBundle(rotatedEnv.json.wrappedRecoveryBundle, oldCodeKek)).rejects.toThrow();
    const newRecovery = await unwrapRecoveryBundle(rotatedEnv.json.wrappedRecoveryBundle, newCodeKek);
    expect(bytesToBase64(newRecovery.keyring.vaultKeyRaw)).toBe(originalVaultKeyB64);

    // 8. The old recovery proof is rejected by the server.
    const replayRecover = await api("/api/auth/recover", {
      method: "POST",
      body: {
        email,
        recoveryVerifier: oldVerifier,
        newAuthSecret,
        newKdf,
        wrappedVaultKey: newEnvelopes.vault,
        wrappedIdentityKey: newEnvelopes.identity,
        newRecoveryVerifier: newVerifier,
        wrappedRecoveryBundle: newWrappedBundle,
      },
    });
    expect(replayRecover.status).toBe(400);
    expect(replayRecover.json.code).toBe("RECOVERY_FAILED");

    // 9. Passkeys registered before recovery were removed.
    const lostOptions = await api("/api/passkeys/login/options", { method: "POST", body: {} });
    const lostResponse = await authenticator.authenticationResponse({
      challenge: lostOptions.json.challenge,
      origin: ORIGIN,
      rpId: RP_ID,
    });
    const lostVerify = await api("/api/passkeys/login/verify", { method: "POST", body: { response: lostResponse } });
    expect(lostVerify.status).toBe(401);
    expect(lostVerify.json.code).toBe("PASSKEY_UNKNOWN");
  });

  it("keeps the existing vault key intact when recovery is verified from a bundle", async () => {
    // Pure crypto check: the bundle built from a keyring round-trips through the recovery code.
    const code = generateRecoveryCode();
    const kek = await recoveryKekFor(code);
    const material = await createKeyringMaterial(await crypto.subtle.importKey(
      "raw",
      base64ToBytes(bytesToBase64(randomBytes(32))) as unknown as BufferSource,
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"],
    ));
    const wrapped = await wrapRecoveryBundle(material.recoveryBundle, kek);
    const { keyring } = await unwrapRecoveryBundle(wrapped, await recoveryKekFor(code));
    const rebuilt = await keyringFromBundle(material.recoveryBundle);
    expect(bytesToBase64(keyring.vaultKeyRaw)).toBe(bytesToBase64(rebuilt.vaultKeyRaw));
    expect(bytesToBase64(keyring.vaultKeyRaw)).toBe(bytesToBase64(material.vaultKeyRaw));
  });
});
