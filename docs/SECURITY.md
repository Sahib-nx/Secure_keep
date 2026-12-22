# Secure Keep — Security and Recovery Model

> Status: reference implementation. It has **not** had an independent security audit and is **not** declared production-ready.

## Key hierarchy

All encryption happens in the browser with the Web Crypto API (AES-256-GCM, ECDH P-256, HKDF, SHA-256).

1. **Account password** → Argon2id (64 bytes, client side):
   - bytes 0–31 = `authSecret`, sent to the server and only stored as an Argon2id hash.
   - bytes 32–63 = `KEK`, never leaves the device.
2. **Vault Key** (random 32 bytes) encrypts item keys; every item has its own random AES-GCM key wrapped by the Vault Key.
3. **Identity key** (ECDH P-256). Its private key and the Vault Key form the **key bundle**.
4. The bundle is wrapped three independent ways:
   - **Password envelope** — wrapped with the password KEK (used for sign-in and on-device unlock).
   - **Recovery envelope** — wrapped with a key derived from the 240-bit recovery code (8 groups of 6 characters, stored only as a server-side hash of its verifier).
   - **Passkey envelope** — wrapped with a random device key held in this browser only, stored on the passkey record. New builds keep the device key as a non-extractable Web Crypto key in IndexedDB, so page scripts cannot read its raw bytes. The server only ever stores the wrapped bundle.

The server stores ciphertext, encrypted key envelopes, wrapped passkey bundles, and the minimum metadata needed for sign-in and sharing. It never receives the password, KEK, Vault Key, identity private key, or recovery code.

## Passkeys (WebAuthn)

Passkeys are implemented with `@simplewebauthn/server` and `@simplewebauthn/browser` (MIT).

### Registration (requires an unlocked vault and re-entering the account password)

1. `POST /api/passkeys/register/options` requires the current password-derived `authSecret` (verified against the stored password hash). A session cookie alone cannot add a passkey. On success it creates a single-use challenge (5-minute TTL) bound to the signed-in user and returns creation options: `residentKey: required`, `userVerification: required`, attestation `none`, existing credentials excluded.
2. The browser/OS creates the credential and may ask for fingerprint, face recognition, screen lock, PIN, or another supported method. Secure Keep never sees biometric data.
3. `POST /api/passkeys/register/verify` consumes the challenge atomically (single use, even when verification fails) and verifies origin, RP ID, challenge, attestation, the user-verification (UV) flag, and signature. The browser wraps the key bundle with a new random device key and sends only that wrapped bundle with the public credential.

### Sign-in (no email or password needed)

1. `POST /api/passkeys/login/options` returns options with an empty allow-list and `userVerification: required`, so the browser offers the passkeys saved for this site and the device must ask for fingerprint, face, screen lock, PIN, or another verification method. This avoids revealing which accounts exist.
2. `POST /api/passkeys/login/verify` consumes the challenge atomically, looks up the credential by ID, and runs full signature verification with the stored public key. The UV flag is required. The signature counter is updated (replay protection).
3. The account must have a verified email address, the same rule as password sign-in.
4. **MFA policy:** if the account has TOTP two-factor enabled, a valid passkey assertion does **not** create a session. The server returns a single-use MFA challenge and the user must enter a TOTP code or a backup code through `POST /api/auth/mfa` first. Only then is the session cookie issued. When TOTP is off, the passkey is sufficient on its own.
5. A normal session is created (same cookie, idle and absolute limits as password sign-in). The response includes the credential's wrapped bundle only in its encrypted form.
6. If this browser holds the device key, it unwraps the bundle locally and the vault opens immediately. Otherwise the session is active but the vault stays **locked**; the user enters their password once to unlock. Passkey sign-in never gives the server the Vault Key.

### Browser key protection

What the device key protects: the wrapped bundle stored on the server is useless without the device key that stays on the passkey device.

- **Old builds: raw key in `localStorage`.** Any script running in the origin can read the key string and copy it out. On first unlock, the app imports that key as a non-extractable CryptoKey, stores it in IndexedDB, and deletes the `localStorage` copy. Existing passkeys keep working.
- **Current builds: non-extractable AES-GCM CryptoKey in IndexedDB.** Web Crypto creates the key with `extractable: false`. JavaScript can use it through `crypto.subtle` but cannot export its bytes, so an injected script cannot quietly copy the key out. IndexedDB alone (raw bytes) would give almost no gain over `localStorage`; the gain comes from non-extractability.
- **What this does not protect against:** script that is already running in the page can still call `crypto.subtle.decrypt` on a wrapped bundle while the user is signed in. It also cannot protect an unlocked vault held in memory, and browser extensions or a compromised browser profile remain outside the app's control. The CSP with script nonces remains the main XSS defence.
- **Fallback:** if IndexedDB or CryptoKey storage is unavailable (some private browsing modes), the key is stored in the old `localStorage` format so passkey unlock still works. The Security Center badge still shows which passkeys open the vault on this device.
- **Passkey PRF (device-bound key from the passkey itself):** this would avoid a separate local key, but browser and authenticator support is still uneven and would change the vault-key wrapping format. It was not adopted, to avoid locking users out of existing vaults.

### Signature counters and synced passkeys

- Single-device passkeys keep strict monotonic counter comparison; a lower or equal counter is rejected.
- Synced (multi-device / backed-up) passkeys may report 0 or a non-increasing counter. For those credentials the monotonic check is skipped, as WebAuthn guidance recommends for synced passkeys. Once a credential is seen as synced, it stays treated as synced.
- Clone detection therefore applies to single-device passkeys only. This is a known, documented trade-off to avoid rejecting valid synced passkeys.

### Management

- `GET /api/passkeys` lists only the caller's passkeys.
- `DELETE /api/passkeys/[id]` removes only a passkey owned by the caller (another user's ID returns 404). Removing a passkey requires only a session because it reduces access and can be reversed by adding a passkey again (which needs the password). The browser also deletes the local device key.
- `PUT`/other bundle edits are not exposed, so a wrapped bundle cannot be swapped for another credential.

## Recovery flow

1. The user fetches the recovery envelope with `GET /api/auth/recovery?email=...`. Unknown emails receive a deterministic fake envelope.
2. The browser unwraps the bundle with the recovery code to obtain the same Vault Key and identity key.
3. The same bundle is re-wrapped with a new password and with a **new recovery code**.
4. `POST /api/auth/recover` verifies the old recovery verifier, stores the new envelopes and new recovery verifier, **deletes all existing passkeys and sessions**, resets MFA, and logs the event.
5. The user receives the new recovery code once. The old code stops working immediately, and old passkeys cannot sign in.

## Vault folders

- Each folder is a separate record with a random id. Its name and icon are encrypted on the device with the Vault Key (AES-256-GCM), with additional authenticated data that binds the folder id and owner. The server stores only the ciphertext, owner id, random folder id, and timestamps. It never sees folder names or icons.
- A credential's folder link (`folderId`) is stored inside the credential's encrypted payload. Moving a credential rewrites that same record in place with its existing item key, so no copy is made and the credential id and sharing stay the same.
- Credentials from older builds have no `folderId`. They decrypt unchanged and appear in Uncategorized. The old free-text folder field is ignored for grouping.
- Deleting a folder removes only the folder record. The browser clears the folder id from credentials that used it, and any credential whose folder is missing is shown as Uncategorized. Credentials are never deleted with a folder.
- Folders are per account. API calls are scoped by the signed-in owner, and another user's folder id returns 404. Family owners have no access to a member's folders. Sharing a credential never shares folders: shared copies carry no folder id, shared views do not show folders, and folder names never leave the owner's vault.
- A user can have up to 200 folders. Folder writes are rate-limited per user.

## Family sharing

Sharing uses ECDH (recipient public key) + HKDF + AES-GCM envelopes per shared item. Revoking a share deletes the envelope and rotates the item key, so future reads fail for the removed recipient. Revocation cannot erase a password a recipient already copied. Family owners get no automatic access to members' private vaults.

Invitations are bearer links: the token is random (32 bytes), stored only as a SHA-256 hash, single-use, and expires in 7 days. The optional email is used only to send the link; joining is not restricted to that email address, so an invite link must be treated as a secret.

Recovery keeps family membership and the identity key pair, so existing shares keep working after recovery; old passkeys and sessions are removed.

## Sessions and transport

- `hearth_session` cookie: `httpOnly`, `SameSite=Lax`, `Secure` in production; 7-day absolute and 2-hour idle limits.
- Mutating API calls require an `Origin` matching `APP_URL` (or the request host in development).
- **Production configuration:** in production `APP_URL` is the trusted origin for CSRF checks, WebAuthn origin/RP ID checks, and email links. If it is missing, malformed, or uses plain `http` for a non-loopback host, the server fails with a configuration error (and logs the exact reason on the server) instead of trusting the `Host` header. A missing scheme is completed (`https` for public hosts, `http` for loopback), trailing slashes and paths are ignored, and `http://localhost` / `http://127.0.0.1` are allowed for local production testing. For HTTPS deployment set `APP_URL=https://your-domain` (no path or trailing slash) and serve the app over HTTPS; the RP ID becomes `your-domain`.
- **Vercel:** when `APP_URL` is not set, the server uses the Vercel system domain (`VERCEL_PROJECT_PRODUCTION_URL`, or `VERCEL_URL`). Preview deployments use their own `VERCEL_URL` hostname. These values are set by Vercel on the server, not by the client. Set `APP_URL` to the exact public origin when you use a custom domain.
- Fixed-window rate limits in MongoDB protect registration, login, recovery, MFA, passkeys, invitations, and family joins.
- Strict CSP with a per-request script nonce, HSTS in production, `X-Frame-Options: DENY`, `nosniff`, and no-store on API responses.

## Known limitations

- A passkey proves identity to the server; vault decryption on a new device still needs the password once, because WebAuthn PRF-derived keys are not yet universally supported.
- Passkey registration and sign-in require user verification (`userVerification: "required"`), so the device asks for fingerprint, face, screen lock, or PIN. A security key that has no PIN or biometric cannot be used. A passkey that exists only on the user's phone opens the browser's phone/hybrid flow on a laptop; add a separate passkey on the laptop to use its local fingerprint or screen lock. Passkeys are tied to the domain (`APP_URL` host), so a passkey added on another domain or on localhost does not work on production. If TOTP is enabled, TOTP is still required as a second factor. Sensitive actions (adding a passkey, password change, MFA disable, recovery-kit regeneration, account deletion) still require the current password-derived `authSecret`.
- Device keys are non-extractable in IndexedDB, but script running in the page can still use them while the page is open, and an unlocked vault is always readable in memory. A compromised browser or extension can read what an unlocked vault can read. If IndexedDB is unavailable, the app falls back to the older readable `localStorage` key format. Passkey unlock does not work across devices; on a new device, enter the password once.
- Recovery removes all passkeys, including ones that still exist on other devices. Register them again from Security Center after recovery.
- Recovery marks the email as verified, because possession of the recovery code is treated as account-ownership proof. It also resets TOTP MFA, which must be enrolled again.
- Removing a family member revokes future access by deleting share records and envelopes, but does not re-encrypt the owner's item at that moment. The removed member cannot fetch ciphertext through the API; anything already copied stays known.
- Family ownership transfer and explicit family deletion are not implemented. An owner leaves by deleting their account, which also removes the family.
- Clone detection (signature counter) applies to single-device passkeys only; synced passkeys are exempt.
- Email verification and invitations use Resend when configured, else Gmail SMTP when `GMAIL_USER` and `GMAIL_APP_PASSWORD` are set; otherwise local `inline` mode shows links on screen.
- Not independently audited; no formal key-rotation schedule for the Vault Key itself (recovery rotates the wrapping, not the Vault Key).
