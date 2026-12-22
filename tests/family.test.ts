import { beforeAll, describe, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { api, makeEnvelope, makeIdentityJwk, registerVerifiedUser, type TestUser } from "./helpers/api";

async function createVaultItem(cookie: string): Promise<string> {
  const id = randomUUID();
  const res = await api("/api/vault", {
    method: "POST",
    cookie,
    body: {
      id,
      ciphertext: randomBytes(64).toString("base64"),
      iv: randomBytes(12).toString("base64"),
      wrappedKey: makeEnvelope(),
    },
  });
  expect(res.status).toBe(201);
  return id;
}

async function shareEnvelope() {
  return {
    ephemeralPublicKey: await makeIdentityJwk(),
    salt: randomBytes(16).toString("base64"),
    iv: randomBytes(12).toString("base64"),
    ciphertext: randomBytes(48).toString("base64"),
  };
}

function tokenFromInvite(inviteUrl: string): string {
  return new URL(inviteUrl).searchParams.get("token") ?? "";
}

async function createFamily(cookie: string, name: string): Promise<string> {
  const res = await api("/api/family", { method: "POST", cookie, body: { name } });
  expect(res.status).toBe(201);
  return res.json.familyId;
}

async function invite(cookie: string): Promise<{ id: string; token: string }> {
  const res = await api("/api/family/invites", { method: "POST", cookie, body: {} });
  expect(res.status).toBe(201);
  return { id: res.json.id, token: tokenFromInvite(res.json.inviteUrl) };
}

describe("multi-user and family isolation", () => {
  let owner: TestUser;
  let member: TestUser;
  let other: TestUser;
  let outsider: TestUser;
  let familyAId: string;

  beforeAll(async () => {
    owner = await registerVerifiedUser("family-owner");
    member = await registerVerifiedUser("family-member");
    other = await registerVerifiedUser("family-other");
    outsider = await registerVerifiedUser("family-outsider");
    familyAId = await createFamily(owner.cookie, "Family A");
  });

  it("lets each user create an independent family group", async () => {
    const familyDId = await createFamily(outsider.cookie, "Family D");
    expect(familyDId).not.toBe(familyAId);

    const a = await api("/api/family", { cookie: owner.cookie });
    expect(a.json.family.name).toBe("Family A");
    const d = await api("/api/family", { cookie: outsider.cookie });
    expect(d.json.family.name).toBe("Family D");
    expect(d.json.family.id).toBe(familyDId);
    expect(d.json.members.map((m: { userId: string }) => m.userId)).toEqual([outsider.userId]);
  });

  it("rejects cancelled, unauthorized, and non-member invitation actions", async () => {
    // A non-member (here the owner of another family) cannot revoke this family's
    // invitation. The invite is scoped to the caller's own family, so it is not found.
    const first = await invite(owner.cookie);
    const revokeByOther = await api(`/api/family/invites/${first.id}`, { method: "DELETE", cookie: outsider.cookie });
    expect([403, 404]).toContain(revokeByOther.status);

    // Owner cancels the invitation; the token no longer works.
    const cancel = await api(`/api/family/invites/${first.id}`, { method: "DELETE", cookie: owner.cookie });
    expect(cancel.status).toBe(200);
    const joinCancelled = await api("/api/family/join", { method: "POST", cookie: member.cookie, body: { token: first.token } });
    expect(joinCancelled.status).toBe(400);
    expect(joinCancelled.json.code).toBe("INVITE_INVALID");

    // Unknown tokens are rejected.
    const bogus = await api("/api/family/join", {
      method: "POST",
      cookie: member.cookie,
      body: { token: "this-is-not-a-real-invitation-token-123456" },
    });
    expect(bogus.status).toBe(400);
    expect(bogus.json.code).toBe("INVITE_INVALID");
  });

  it("allows joining once, then blocks a second join or a second family", async () => {
    const inv = await invite(owner.cookie);
    const join = await api("/api/family/join", { method: "POST", cookie: other.cookie, body: { token: inv.token } });
    expect(join.status).toBe(200);
    expect(join.json.familyId).toBe(familyAId);

    // A used token cannot add another account.
    const reuse = await api("/api/family/join", { method: "POST", cookie: member.cookie, body: { token: inv.token } });
    expect(reuse.status).toBe(400);
    expect(reuse.json.code).toBe("INVITE_INVALID");

    // A member cannot create or join a second family.
    expect((await api("/api/family", { method: "POST", cookie: other.cookie, body: { name: "Second" } })).status).toBe(409);
    const inv2 = await invite(owner.cookie);
    const secondFamilyJoin = await api("/api/family/join", { method: "POST", cookie: other.cookie, body: { token: inv2.token } });
    expect(secondFamilyJoin.status).toBe(409);

    // A member cannot invite, remove members, or revoke invitations.
    expect((await api("/api/family/invites", { method: "POST", cookie: other.cookie, body: {} })).status).toBe(403);
    expect((await api(`/api/family/invites/${inv2.id}`, { method: "DELETE", cookie: other.cookie })).status).toBe(403);
    expect((await api(`/api/family/members/${member.userId}`, { method: "DELETE", cookie: other.cookie })).status).toBe(403);

    // Owner adds the intended member.
    const joinMember = await api("/api/family/join", { method: "POST", cookie: member.cookie, body: { token: inv2.token } });
    expect(joinMember.status).toBe(200);
  });

  it("keeps private vaults isolated from other users and the family owner", async () => {
    const itemId = await createVaultItem(member.cookie);

    const ownList = await api("/api/vault", { cookie: member.cookie });
    expect(ownList.json.entries.map((e: { id: string }) => e.id)).toContain(itemId);

    for (const cookie of [owner.cookie, other.cookie, outsider.cookie]) {
      expect((await api(`/api/vault/${itemId}`, { cookie })).status).toBe(404);
      const patch = await api(`/api/vault/${itemId}`, {
        method: "PATCH",
        cookie,
        body: { ciphertext: randomBytes(64).toString("base64"), iv: randomBytes(12).toString("base64") },
      });
      expect(patch.status).toBe(404);
      expect((await api(`/api/vault/${itemId}`, { method: "DELETE", cookie })).status).toBe(404);
    }

    // The member's item is still intact and not visible in the owner's list.
    expect((await api(`/api/vault/${itemId}`, { cookie: member.cookie })).status).toBe(200);
    const ownerList = await api("/api/vault", { cookie: owner.cookie });
    expect(ownerList.json.entries.map((e: { id: string }) => e.id)).not.toContain(itemId);
  });

  it("shares only with family members, only by the owner, and revokes correctly", async () => {
    const itemId = await createVaultItem(owner.cookie);
    const envelopeFor = async (recipientId: string) => ({
      recipientId,
      envelope: await shareEnvelope(),
    });

    // Cannot share with someone outside the family.
    const outsideShare = await api(`/api/vault/${itemId}/shares`, {
      method: "PUT",
      cookie: owner.cookie,
      body: {
        ciphertext: randomBytes(64).toString("base64"),
        iv: randomBytes(12).toString("base64"),
        wrappedKey: makeEnvelope(),
        shares: [await envelopeFor(outsider.userId)],
      },
    });
    expect(outsideShare.status).toBe(403);
    expect(outsideShare.json.code).toBe("NOT_FAMILY_MEMBER");

    // Cannot share with yourself.
    const selfShare = await api(`/api/vault/${itemId}/shares`, {
      method: "PUT",
      cookie: owner.cookie,
      body: {
        ciphertext: randomBytes(64).toString("base64"),
        iv: randomBytes(12).toString("base64"),
        wrappedKey: makeEnvelope(),
        shares: [await envelopeFor(owner.userId)],
      },
    });
    expect(selfShare.status).toBe(400);
    expect(selfShare.json.code).toBe("SELF_SHARE");

    // A non-owner cannot change sharing for someone else's item.
    const stolenShare = await api(`/api/vault/${itemId}/shares`, {
      method: "PUT",
      cookie: member.cookie,
      body: {
        ciphertext: randomBytes(64).toString("base64"),
        iv: randomBytes(12).toString("base64"),
        wrappedKey: makeEnvelope(),
        shares: [await envelopeFor(member.userId)],
      },
    });
    expect(stolenShare.status).toBe(404);

    // Owner shares with member.
    const share = await api(`/api/vault/${itemId}/shares`, {
      method: "PUT",
      cookie: owner.cookie,
      body: {
        ciphertext: randomBytes(64).toString("base64"),
        iv: randomBytes(12).toString("base64"),
        wrappedKey: makeEnvelope(),
        shares: [await envelopeFor(member.userId)],
      },
    });
    expect(share.status).toBe(200);
    expect(share.json.sharedWith).toEqual([member.userId]);

    const memberShares = await api("/api/shares/with-me", { cookie: member.cookie });
    expect(memberShares.json.shares.map((s: { entryId: string }) => s.entryId)).toContain(itemId);

    // Other family members and other families do not see the share.
    expect((await api("/api/shares/with-me", { cookie: other.cookie })).json.shares).toHaveLength(0);
    expect((await api("/api/shares/with-me", { cookie: outsider.cookie })).json.shares).toHaveLength(0);

    // The recipient cannot see the owner's private item through the vault routes.
    expect((await api(`/api/vault/${itemId}`, { cookie: member.cookie })).status).toBe(404);

    // Owner revokes.
    const revoke = await api(`/api/vault/${itemId}/shares`, {
      method: "PUT",
      cookie: owner.cookie,
      body: {
        ciphertext: randomBytes(64).toString("base64"),
        iv: randomBytes(12).toString("base64"),
        wrappedKey: makeEnvelope(),
        shares: [],
      },
    });
    expect(revoke.status).toBe(200);
    expect(revoke.json.revoked).toBe(1);
    expect((await api("/api/shares/with-me", { cookie: member.cookie })).json.shares).toHaveLength(0);
  });

  it("revokes shares when a member is removed or leaves", async () => {
    const itemId = await createVaultItem(owner.cookie);
    const withMember = async (recipientId: string) => ({
      ciphertext: randomBytes(64).toString("base64"),
      iv: randomBytes(12).toString("base64"),
      wrappedKey: makeEnvelope(),
      shares: [{ recipientId, envelope: await shareEnvelope() }],
    });

    // Owner removes the member; the share disappears and the item stays private.
    expect(
      (
        await api(`/api/vault/${itemId}/shares`, {
          method: "PUT",
          cookie: owner.cookie,
          body: await withMember(member.userId),
        })
      ).status,
    ).toBe(200);
    expect((await api("/api/shares/with-me", { cookie: member.cookie })).json.shares.length).toBe(1);

    // Members cannot remove the owner.
    expect((await api(`/api/family/members/${owner.userId}`, { method: "DELETE", cookie: other.cookie })).status).toBe(403);
    // The owner cannot leave; a member can.
    expect((await api("/api/family/leave", { method: "POST", cookie: owner.cookie })).status).toBe(400);

    const remove = await api(`/api/family/members/${member.userId}`, { method: "DELETE", cookie: owner.cookie });
    expect(remove.status).toBe(200);
    expect(remove.json.revoked).toBeGreaterThanOrEqual(1);
    expect((await api("/api/shares/with-me", { cookie: member.cookie })).json.shares).toHaveLength(0);
    const left = await api("/api/family", { cookie: member.cookie });
    expect(left.json.family).toBeNull();

    // Removed member can create a new family of their own; the old one is untouched.
    const ownFamily = await createFamily(member.cookie, "Member New Family");
    expect(ownFamily).not.toBe(familyAId);

    // Another member shares with the owner, then leaves: the share is revoked.
    const secondItem = await createVaultItem(owner.cookie);
    expect(
      (
        await api(`/api/vault/${secondItem}/shares`, {
          method: "PUT",
          cookie: owner.cookie,
          body: await withMember(other.userId),
        })
      ).status,
    ).toBe(200);
    expect((await api("/api/shares/with-me", { cookie: other.cookie })).json.shares.length).toBe(1);

    const leave = await api("/api/family/leave", { method: "POST", cookie: other.cookie });
    expect(leave.status).toBe(200);
    expect((await api("/api/shares/with-me", { cookie: other.cookie })).json.shares).toHaveLength(0);
    expect((await api("/api/family", { cookie: owner.cookie })).json.members.map((m: { userId: string }) => m.userId)).toEqual([
      owner.userId,
    ]);
  });
});
