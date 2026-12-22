# Secure Keep — Manual Security Testing

Run automated checks first:

```bash
npm test
TEST_BASE_URL=http://127.0.0.1:3000 npm run test:integration
```

Then check these by hand in a browser (use `http://localhost:3000`; passkeys need localhost or HTTPS).

## Accounts and passkeys

- [ ] Create two accounts (A and B) and verify their emails.
- [ ] Sign in as A, open Security Center, add a passkey. Confirm the browser asks for fingerprint, face, PIN, or screen lock.
- [ ] Add a passkey: the app must ask for your account password first. A wrong password must be rejected and must not open the device prompt.
- [ ] Sign out. Use "Sign in with a passkey" without typing an email. Confirm the vault opens on the same device.
- [ ] In DevTools: the passkey device key must not be in localStorage as a readable value. Application > IndexedDB > securekeep-keystore > device-keys should hold an entry, and reading its raw bytes from the console must fail or show no key material.
- [ ] Migration: with an old build that stored `securekeep.passkey.<id>` in localStorage, open the app and sign in with the passkey. It must still unlock, and the localStorage entry must be removed after the first successful unlock.
- [ ] Check the browser console for errors on login, registration, vault, sharing, recovery, and security pages.
- [ ] Confirm a credential website value like `javascript:alert(1)` is shown as plain text and not as a clickable link.
- [ ] Turn on two-factor authentication in Account settings. Sign out and sign in with the passkey. Confirm the app asks for an authenticator or backup code before opening the dashboard (MFA must not be skipped).
- [ ] Check a synced passkey from a passkey provider (for example iCloud Keychain or Google Password Manager) and confirm sign-in works more than once.
- [ ] Add a second passkey (another browser profile or device). Confirm both appear in the list.
- [ ] Remove one passkey. Confirm it can no longer sign in.
- [ ] On a different browser profile, sign in with the passkey. Confirm the vault stays locked and the password unlocks it.
- [ ] Clear site data and confirm the old passkey no longer unlocks the vault by itself.

## Recovery

- [ ] Register a passkey, then recover with the recovery code and a new password.
- [ ] Confirm the old password fails, the new password opens the same vault items, and a new recovery code is shown.
- [ ] Confirm the old recovery code is rejected.
- [ ] Confirm old passkeys were removed and must be added again.
- [ ] Confirm old sessions are signed out.

## Multi-user and family isolation

- [ ] A and B each create their own family group. Confirm neither sees the other's group.
- [ ] A invites B to Family A. B accepts. Confirm B cannot read items A did not share.
- [ ] A shares one credential with B. Confirm only that item is visible to B.
- [ ] A revokes the share. Confirm B can no longer open it.
- [ ] As B, try to open A's vault item URL or API path directly. Expect 404.
- [ ] As family owner, confirm you cannot read members' private items.

## General

- [ ] Inspect network responses: no plaintext passwords, vault keys, recovery codes, or session tokens.
- [ ] Confirm cookies are `HttpOnly` and `SameSite=Lax` (and `Secure` under HTTPS).
- [ ] Confirm repeated wrong sign-ins are rate limited.
- [ ] Confirm a request without a matching `Origin` header is rejected for mutating routes.
- [ ] Production config: run `npm run build` and `npm start` without `APP_URL` in production. Passkey, CSRF, and email-origin calls must fail with a configuration error instead of using the request Host header. Then set `APP_URL=https://your-domain` and confirm sign-in works.
- [ ] Confirm vault locks after 15 minutes idle and on page reload.
