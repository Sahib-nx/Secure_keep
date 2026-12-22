import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { totpCode } from "@/lib/server/totp";
import { api, BASE_URL, makeEnvelope, registerVerifiedUser } from "./helpers/api";

function currentTotp(secret: string): string {
  return totpCode(secret, Math.floor(Date.now() / 1000 / 30));
}

async function passwordLogin(email: string, authSecret: string) {
  return api("/api/auth/login", { method: "POST", body: { email, authSecret } });
}

describe("sessions and sensitive account operations", () => {
  it("lists sessions, revokes only own sessions, and signs out other devices", async () => {
    const userA = await registerVerifiedUser("sessions-a");
    const userB = await registerVerifiedUser("sessions-b");
    const second = await passwordLogin(userA.email, userA.authSecret);
    expect(second.status).toBe(200);
    expect(second.cookie).toBeTruthy();
    const cookie2 = second.cookie as string;

    const listA = await api("/api/sessions", { cookie: userA.cookie });
    expect(listA.status).toBe(200);
    expect(listA.json.sessions.length).toBeGreaterThanOrEqual(2);
    const otherSession = listA.json.sessions.find((s: { current: boolean }) => !s.current);
    expect(otherSession).toBeTruthy();

    // Another user cannot revoke this user's session.
    const cross = await api(`/api/sessions/${otherSession.id}`, { method: "DELETE", cookie: userB.cookie });
    expect(cross.status).toBe(404);
    expect((await api("/api/auth/me", { cookie: cookie2 })).status).toBe(200);

    // Revoke all other devices: the current session stays, the second login stops working.
    const revokeOthers = await api("/api/sessions/revoke-others", { method: "POST", cookie: userA.cookie });
    expect(revokeOthers.status).toBe(200);
    expect((await api("/api/auth/me", { cookie: cookie2 })).status).toBe(401);
    expect((await api("/api/auth/me", { cookie: userA.cookie })).status).toBe(200);

    // Signing out the current session ends it.
    const listAfter = await api("/api/sessions", { cookie: userA.cookie });
    const current = listAfter.json.sessions.find((s: { current: boolean }) => s.current);
    const selfRevoke = await api(`/api/sessions/${current.id}`, { method: "DELETE", cookie: userA.cookie });
    expect(selfRevoke.status).toBe(200);
    expect((await api("/api/auth/me", { cookie: userA.cookie })).status).toBe(401);
  });

  it("requires the current password to change the password and signs out other sessions", async () => {
    const user = await registerVerifiedUser("password-change");
    const other = await passwordLogin(user.email, user.authSecret);
    expect(other.status).toBe(200);
    const otherCookie = other.cookie as string;

    const newKdf = { salt: randomBytes(16).toString("base64"), memoryKiB: 65536, iterations: 3, parallelism: 1 };
    const newAuthSecret = randomBytes(32).toString("base64");
    const body = {
      currentAuthSecret: user.authSecret,
      newAuthSecret,
      newKdf,
      wrappedVaultKey: makeEnvelope(),
      wrappedIdentityKey: makeEnvelope(),
    };

    // Wrong current password: rejected, nothing changes.
    const wrong = await api("/api/account/password", {
      method: "POST",
      cookie: user.cookie,
      body: { ...body, currentAuthSecret: randomBytes(32).toString("base64") },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.json.code).toBe("INVALID_CURRENT_PASSWORD");
    expect((await api("/api/auth/me", { cookie: otherCookie })).status).toBe(200);

    // Correct current password: succeeds and revokes every other session.
    const ok = await api("/api/account/password", { method: "POST", cookie: user.cookie, body });
    expect(ok.status).toBe(200);
    expect((await api("/api/auth/me", { cookie: user.cookie })).status).toBe(200);
    expect((await api("/api/auth/me", { cookie: otherCookie })).status).toBe(401);

    // Old password no longer works; the new one does.
    expect((await passwordLogin(user.email, user.authSecret)).status).toBe(401);
    expect((await passwordLogin(user.email, newAuthSecret)).status).toBe(200);
  });

  it("requires the current password to disable MFA", async () => {
    const user = await registerVerifiedUser("mfa-disable");
    const setup = await api("/api/account/mfa/setup", { method: "POST", body: {}, cookie: user.cookie });
    expect(setup.status).toBe(200);
    const secret: string = setup.json.secret;
    const enable = await api("/api/account/mfa/enable", {
      method: "POST",
      cookie: user.cookie,
      body: { code: currentTotp(secret) },
    });
    expect(enable.status).toBe(200);

    const wrong = await api("/api/account/mfa/disable", {
      method: "POST",
      cookie: user.cookie,
      body: { currentAuthSecret: randomBytes(32).toString("base64"), code: currentTotp(secret) },
    });
    expect(wrong.status).toBe(401);
    expect((await api("/api/auth/me", { cookie: user.cookie })).json.user.mfaEnabled).toBe(true);

    const ok = await api("/api/account/mfa/disable", {
      method: "POST",
      cookie: user.cookie,
      body: { currentAuthSecret: user.authSecret, code: currentTotp(secret) },
    });
    expect(ok.status).toBe(200);
    expect((await api("/api/auth/me", { cookie: user.cookie })).json.user.mfaEnabled).toBe(false);
  });

  it("requires the current password to delete the account", async () => {
    const user = await registerVerifiedUser("delete-account");
    const wrong = await api("/api/account/delete", {
      method: "DELETE",
      cookie: user.cookie,
      body: { currentAuthSecret: randomBytes(32).toString("base64") },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.json.code).toBe("INVALID_CURRENT_PASSWORD");
    // The account and session are still valid after the rejected attempt.
    expect((await api("/api/auth/me", { cookie: user.cookie })).status).toBe(200);
  });

  it("rejects mutating requests without a matching Origin header", async () => {
    const noOrigin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email: "x@example.com", authSecret: "irrelevant" }),
    });
    expect(noOrigin.status).toBe(403);

    const evilOrigin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: "https://evil.example",
      },
      body: JSON.stringify({ email: "x@example.com", authSecret: "irrelevant" }),
    });
    expect(evilOrigin.status).toBe(403);
  });
});
