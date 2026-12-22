import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { SoftAuthenticator } from "./helpers/soft-authenticator";
import {
  api,
  BASE_URL,
  expireChallenge,
  makeEnvelope,
  ORIGIN,
  registerVerifiedUser,
  type TestUser,
} from "./helpers/api";

const RP_ID = new URL(BASE_URL).hostname;

async function registrationFor(cookie: string, authSecret: string, authenticator: SoftAuthenticator, origin = ORIGIN) {
  const options = await api("/api/passkeys/register/options", {
    method: "POST",
    body: { currentAuthSecret: authSecret },
    cookie,
  });
  expect(options.status).toBe(200);
  const response = await authenticator.registrationResponse({
    challenge: options.json.challenge,
    origin,
    rpId: options.json.rp.id,
  });
  return { options: options.json, response };
}

async function loginOptions() {
  const res = await api("/api/passkeys/login/options", { method: "POST", body: {} });
  expect(res.status).toBe(200);
  expect(res.json.userVerification).toBe("required");
  return res.json;
}

async function assertionFor(authenticator: SoftAuthenticator, origin = ORIGIN) {
  const options = await loginOptions();
  const response = await authenticator.authenticationResponse({
    challenge: options.challenge,
    origin,
    rpId: RP_ID,
  });
  return response;
}

describe("passkeys: registration, sign-in, replay and isolation", () => {
  let userA: TestUser;
  let userB: TestUser;
  let authA: SoftAuthenticator;
  let passkeyAId: string;
  let wrappedBundleA: { ciphertext: string; iv: string };

  beforeAll(async () => {
    userA = await registerVerifiedUser("passkey-a");
    userB = await registerVerifiedUser("passkey-b");
    authA = await SoftAuthenticator.create();
  });

  it("registers a passkey after server-side attestation verification", async () => {
    const { options, response } = await registrationFor(userA.cookie, userA.authSecret, authA);
    expect(options.challenge).toBeTruthy();
    expect(options.rp.id).toBe(RP_ID);
    expect(options.excludeCredentials).toEqual([]);
    expect(options.authenticatorSelection.userVerification).toBe("required");

    wrappedBundleA = makeEnvelope();
    const verify = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: userA.cookie,
      body: { response, wrappedBundle: wrappedBundleA, deviceName: "Test laptop" },
    });
    expect(verify.status).toBe(201);
    expect(verify.json.passkey.deviceName).toBe("Test laptop");
    expect(verify.json.passkey.deviceKeyStored).toBe(true);
    passkeyAId = verify.json.passkey.id;

    const list = await api("/api/passkeys", { cookie: userA.cookie });
    expect(list.status).toBe(200);
    expect(list.json.passkeys).toHaveLength(1);
    expect(list.json.passkeys[0].id).toBe(passkeyAId);
  });

  it("lists the new passkey in the next registration options", async () => {
    const options = await api("/api/passkeys/register/options", { method: "POST", body: { currentAuthSecret: userA.authSecret }, cookie: userA.cookie });
    expect(options.status).toBe(200);
    expect(options.json.excludeCredentials.map((c: { id: string }) => c.id)).toContain(authA.credentialIdBase64Url);
  });

  it("rejects a reused registration challenge", async () => {
    const userC = await registerVerifiedUser("passkey-replay");
    const fresh = await SoftAuthenticator.create();
    const options = await api("/api/passkeys/register/options", { method: "POST", body: { currentAuthSecret: userC.authSecret }, cookie: userC.cookie });
    const response = await fresh.registrationResponse({
      challenge: options.json.challenge,
      origin: ORIGIN,
      rpId: RP_ID,
    });
    const body = { response, wrappedBundle: makeEnvelope(), deviceName: "Replay device" };
    const first = await api("/api/passkeys/register/verify", { method: "POST", cookie: userC.cookie, body });
    expect(first.status).toBe(201);
    // The exact same response cannot be submitted again: the challenge was already used.
    const second = await api("/api/passkeys/register/verify", { method: "POST", cookie: userC.cookie, body });
    expect(second.status).toBe(400);
    expect(second.json.code).toBe("PASSKEY_EXPIRED");
  });

  it("rejects a registration response from another origin", async () => {
    const { response } = await registrationFor(userA.cookie, userA.authSecret, authA, "https://evil.example");
    const verify = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: userA.cookie,
      body: { response, wrappedBundle: makeEnvelope(), deviceName: "Evil" },
    });
    expect(verify.status).toBe(400);
    expect(verify.json.code).toBe("PASSKEY_INVALID");
  });

  it("rejects an expired registration challenge", async () => {
    const { options, response } = await registrationFor(userA.cookie, userA.authSecret, authA);
    await expireChallenge(options.challenge);
    const verify = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: userA.cookie,
      body: { response, wrappedBundle: makeEnvelope(), deviceName: "Late" },
    });
    expect(verify.status).toBe(400);
    expect(verify.json.code).toBe("PASSKEY_EXPIRED");
  });

  it("signs in with a passkey without an email or password", async () => {
    const response = await assertionFor(authA);
    const verify = await api("/api/passkeys/login/verify", { method: "POST", body: { response } });
    expect(verify.status).toBe(200);
    expect(verify.cookie).toBeTruthy();
    expect(verify.json.user.id).toBe(userA.userId);
    expect(verify.json.passkey.wrappedBundle).toEqual(wrappedBundleA);
    expect(verify.json.envelopes.vault).toBeTruthy();

    const me = await api("/api/auth/me", { cookie: verify.cookie });
    expect(me.status).toBe(200);
    expect(me.json.user.id).toBe(userA.userId);
  });

  it("rejects a replayed passkey assertion (challenge is single-use)", async () => {
    const response = await assertionFor(authA);
    const first = await api("/api/passkeys/login/verify", { method: "POST", body: { response } });
    expect(first.status).toBe(200);
    const replay = await api("/api/passkeys/login/verify", { method: "POST", body: { response } });
    expect(replay.status).toBe(400);
    expect(replay.json.code).toBe("PASSKEY_EXPIRED");
  });

  it("rejects a tampered assertion signature", async () => {
    const response = await assertionFor(authA);
    const sig = Buffer.from(response.response.signature, "base64url");
    sig[0] ^= 0xff;
    const tampered = {
      ...response,
      response: { ...response.response, signature: sig.toString("base64url") },
    };
    const verify = await api("/api/passkeys/login/verify", { method: "POST", body: { response: tampered } });
    expect(verify.status).toBe(401);
    expect(verify.json.code).toBe("PASSKEY_INVALID");
  });

  it("rejects an assertion from an origin that does not match", async () => {
    const response = await assertionFor(authA, "https://evil.example");
    const verify = await api("/api/passkeys/login/verify", { method: "POST", body: { response } });
    expect(verify.status).toBe(401);
    expect(verify.json.code).toBe("PASSKEY_INVALID");
  });

  it("rejects an unknown passkey credential", async () => {
    const stranger = await SoftAuthenticator.create();
    const response = await assertionFor(stranger);
    const verify = await api("/api/passkeys/login/verify", { method: "POST", body: { response } });
    expect(verify.status).toBe(401);
    expect(verify.json.code).toBe("PASSKEY_UNKNOWN");
  });

  it("does not allow the passkey endpoints without a session", async () => {
    expect((await api("/api/passkeys")).status).toBe(401);
    expect((await api("/api/passkeys/register/options", { method: "POST", body: {} })).status).toBe(401);
    expect(
      (
        await api("/api/passkeys/register/verify", {
          method: "POST",
          body: { response: {}, wrappedBundle: makeEnvelope() },
        })
      ).status,
    ).toBe(401);
  });

  it("requires the current password before starting passkey registration", async () => {
    const user = await registerVerifiedUser("passkey-reauth");
    const missing = await api("/api/passkeys/register/options", { method: "POST", body: {}, cookie: user.cookie });
    expect(missing.status).toBe(400);
    const wrong = await api("/api/passkeys/register/options", {
      method: "POST",
      body: { currentAuthSecret: randomBytes(32).toString("base64") },
      cookie: user.cookie,
    });
    expect(wrong.status).toBe(401);
    expect(wrong.json.code).toBe("INVALID_CURRENT_PASSWORD");
    const ok = await api("/api/passkeys/register/options", {
      method: "POST",
      body: { currentAuthSecret: user.authSecret },
      cookie: user.cookie,
    });
    expect(ok.status).toBe(200);
  });

  it("isolates passkeys between users", async () => {
    const listB = await api("/api/passkeys", { cookie: userB.cookie });
    expect(listB.status).toBe(200);
    expect(listB.json.passkeys).toHaveLength(0);

    // User B cannot remove user A's passkey.
    const attempt = await api(`/api/passkeys/${passkeyAId}`, { method: "DELETE", cookie: userB.cookie });
    expect(attempt.status).toBe(404);

    const listA = await api("/api/passkeys", { cookie: userA.cookie });
    expect(listA.json.passkeys).toHaveLength(1);

    // User B can register a separate passkey; it does not appear in A's list.
    const authB = await SoftAuthenticator.create();
    const { response } = await registrationFor(userB.cookie, userB.authSecret, authB);
    const verifyB = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: userB.cookie,
      body: { response, wrappedBundle: makeEnvelope(), deviceName: "B phone" },
    });
    expect(verifyB.status).toBe(201);

    const afterA = await api("/api/passkeys", { cookie: userA.cookie });
    expect(afterA.json.passkeys).toHaveLength(1);
    expect(afterA.json.passkeys[0].id).toBe(passkeyAId);
  });

  it("removes a passkey and blocks future sign-in with it", async () => {
    const removed = await api(`/api/passkeys/${passkeyAId}`, { method: "DELETE", cookie: userA.cookie });
    expect(removed.status).toBe(200);

    const list = await api("/api/passkeys", { cookie: userA.cookie });
    expect(list.json.passkeys).toHaveLength(0);

    const response = await assertionFor(authA);
    const verify = await api("/api/passkeys/login/verify", { method: "POST", body: { response } });
    expect(verify.status).toBe(401);
    expect(verify.json.code).toBe("PASSKEY_UNKNOWN");
  });
});

async function loginWithCounter(authenticator: SoftAuthenticator, counter: number) {
  const options = await loginOptions();
  const response = await authenticator.authenticationResponse({
    challenge: options.challenge,
    origin: ORIGIN,
    rpId: RP_ID,
    counter,
  });
  return api("/api/passkeys/login/verify", { method: "POST", body: { response } });
}

describe("passkeys: signature counters", () => {
  it("accepts a synced passkey that reports zero or a lower counter", async () => {
    const user = await registerVerifiedUser("passkey-synced");
    const authenticator = await SoftAuthenticator.create();
    const options = await api("/api/passkeys/register/options", { method: "POST", body: { currentAuthSecret: user.authSecret }, cookie: user.cookie });
    const response = await authenticator.registrationResponse({
      challenge: options.json.challenge,
      origin: ORIGIN,
      rpId: RP_ID,
      backedUp: true,
    });
    const verify = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: user.cookie,
      body: { response, wrappedBundle: makeEnvelope(), deviceName: "Synced phone" },
    });
    expect(verify.status).toBe(201);
    expect(verify.json.passkey.backedUp).toBe(true);
    expect(verify.json.passkey.deviceType).toBe("multiDevice");

    for (const counter of [5, 0, 2, 0]) {
      const login = await loginWithCounter(authenticator, counter);
      expect(login.status).toBe(200);
      expect(login.json.user.id).toBe(user.userId);
    }
  });

  it("rejects a lower counter for a single-device passkey", async () => {
    const user = await registerVerifiedUser("passkey-single");
    const authenticator = await SoftAuthenticator.create();
    const options = await api("/api/passkeys/register/options", { method: "POST", body: { currentAuthSecret: user.authSecret }, cookie: user.cookie });
    const response = await authenticator.registrationResponse({
      challenge: options.json.challenge,
      origin: ORIGIN,
      rpId: RP_ID,
    });
    const verify = await api("/api/passkeys/register/verify", {
      method: "POST",
      cookie: user.cookie,
      body: { response, wrappedBundle: makeEnvelope(), deviceName: "Single phone" },
    });
    expect(verify.status).toBe(201);
    expect(verify.json.passkey.backedUp).toBe(false);
    expect(verify.json.passkey.deviceType).toBe("singleDevice");

    expect((await loginWithCounter(authenticator, 5)).status).toBe(200);
    const rollback = await loginWithCounter(authenticator, 3);
    expect(rollback.status).toBe(401);
    expect(rollback.json.code).toBe("PASSKEY_INVALID");
    // A higher counter still works after the rejected attempt.
    expect((await loginWithCounter(authenticator, 6)).status).toBe(200);
  });
});
