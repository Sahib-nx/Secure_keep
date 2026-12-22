import { describe, expect, it } from "vitest";
import { totpCode } from "@/lib/server/totp";
import { SoftAuthenticator } from "./helpers/soft-authenticator";
import { api, BASE_URL, makeEnvelope, ORIGIN, registerVerifiedUser } from "./helpers/api";

const RP_ID = new URL(BASE_URL).hostname;

function currentTotp(secret: string): string {
  return totpCode(secret, Math.floor(Date.now() / 1000 / 30));
}

async function loginWithPasskey(authenticator: SoftAuthenticator) {
  const options = await api("/api/passkeys/login/options", { method: "POST", body: {} });
  expect(options.status).toBe(200);
  const response = await authenticator.authenticationResponse({
    challenge: options.json.challenge,
    origin: ORIGIN,
    rpId: RP_ID,
  });
  return api("/api/passkeys/login/verify", { method: "POST", body: { response } });
}

describe("passkeys follow the existing MFA policy", () => {
  it("requires TOTP after passkey verification when MFA is enabled", async () => {
    const user = await registerVerifiedUser("passkey-mfa");
    const authenticator = await SoftAuthenticator.create();

    // Register a passkey while signed in.
    const regOptions = await api("/api/passkeys/register/options", { method: "POST", body: { currentAuthSecret: user.authSecret }, cookie: user.cookie });
    const regResponse = await authenticator.registrationResponse({
      challenge: regOptions.json.challenge,
      origin: ORIGIN,
      rpId: RP_ID,
    });
    const regVerify = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: user.cookie,
      body: { response: regResponse, wrappedBundle: makeEnvelope(), deviceName: "MFA device" },
    });
    expect(regVerify.status).toBe(201);

    // Turn on TOTP MFA.
    const setup = await api("/api/account/mfa/setup", { method: "POST", body: {}, cookie: user.cookie });
    expect(setup.status).toBe(200);
    const secret: string = setup.json.secret;
    const enable = await api("/api/account/mfa/enable", {
      method: "POST",
      cookie: user.cookie,
      body: { code: currentTotp(secret) },
    });
    expect(enable.status).toBe(200);
    const backupCodes: string[] = enable.json.backupCodes;
    expect(backupCodes.length).toBeGreaterThan(0);

    // Password sign-in requires MFA (existing behavior).
    const pwLogin = await api("/api/auth/login", { method: "POST", body: { email: user.email, authSecret: user.authSecret } });
    expect(pwLogin.status).toBe(200);
    expect(pwLogin.json.mfaRequired).toBe(true);

    // Passkey sign-in must NOT create a session yet; it returns an MFA challenge.
    const pkVerify = await loginWithPasskey(authenticator);
    expect(pkVerify.status).toBe(200);
    expect(pkVerify.json.mfaRequired).toBe(true);
    expect(pkVerify.json.challengeToken).toBeTruthy();
    expect(pkVerify.cookie).toBeUndefined();
    expect(pkVerify.json.passkey.wrappedBundle).not.toBeNull();
    expect(pkVerify.json.user).toBeUndefined();

    // A wrong code fails and no session exists.
    const wrong = await api("/api/auth/mfa", {
      method: "POST",
      body: { challengeToken: pkVerify.json.challengeToken, code: "111111" },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.cookie).toBeUndefined();

    // The challenge survives a wrong code and accepts a valid TOTP code.
    const ok = await api("/api/auth/mfa", {
      method: "POST",
      body: { challengeToken: pkVerify.json.challengeToken, code: currentTotp(secret) },
    });
    expect(ok.status).toBe(200);
    expect(ok.cookie).toBeTruthy();
    expect(ok.json.user.id).toBe(user.userId);

    const me = await api("/api/auth/me", { cookie: ok.cookie });
    expect(me.status).toBe(200);
    expect(me.json.user.id).toBe(user.userId);

    // The MFA challenge is single-use.
    const replay = await api("/api/auth/mfa", {
      method: "POST",
      body: { challengeToken: pkVerify.json.challengeToken, code: currentTotp(secret) },
    });
    expect(replay.status).toBe(400);
    expect(replay.json.code).toBe("MFA_EXPIRED");

    // A backup code also works for passkey sign-in and is consumed once.
    const secondPk = await loginWithPasskey(authenticator);
    expect(secondPk.json.mfaRequired).toBe(true);
    const backupOk = await api("/api/auth/mfa", {
      method: "POST",
      body: { challengeToken: secondPk.json.challengeToken, code: backupCodes[0] },
    });
    expect(backupOk.status).toBe(200);
    expect(backupOk.cookie).toBeTruthy();

    const thirdPk = await loginWithPasskey(authenticator);
    expect(thirdPk.json.mfaRequired).toBe(true);
    const reusedBackup = await api("/api/auth/mfa", {
      method: "POST",
      body: { challengeToken: thirdPk.json.challengeToken, code: backupCodes[0] },
    });
    expect(reusedBackup.status).toBe(401);
    expect(reusedBackup.json.code).toBe("INVALID_MFA_CODE");
  });

  it("does not require a second factor when MFA is off", async () => {
    const user = await registerVerifiedUser("passkey-no-mfa");
    const authenticator = await SoftAuthenticator.create();
    const regOptions = await api("/api/passkeys/register/options", { method: "POST", body: { currentAuthSecret: user.authSecret }, cookie: user.cookie });
    const regResponse = await authenticator.registrationResponse({
      challenge: regOptions.json.challenge,
      origin: ORIGIN,
      rpId: RP_ID,
    });
    expect(
      (
        await api("/api/passkeys/register/verify", {
          method: "POST",
          cookie: user.cookie,
          body: { response: regResponse, wrappedBundle: makeEnvelope(), deviceName: "Plain device" },
        })
      ).status,
    ).toBe(201);

    const pkVerify = await loginWithPasskey(authenticator);
    expect(pkVerify.status).toBe(200);
    expect(pkVerify.json.mfaRequired).toBe(false);
    expect(pkVerify.cookie).toBeTruthy();
  });
});
