# Secure Keep — Architecture

## Overview

Next.js 15 App Router application with a MongoDB + Mongoose data layer and a browser-side encryption layer.

- **Client**: React 19 components under `src/app` and `src/components`. Providers: `AuthProvider` (session, in-memory keyring, auto-lock), `VaultProvider` (decrypt and CRUD in memory), `ThemeProvider`.
- **Crypto**: `src/lib/crypto` — Argon2id KDF (`kdf.ts`), AES-GCM helpers (`aes.ts`), key envelopes and keyring (`keyring.ts`), per-item vault keys (`vault.ts`), ECDH sharing (`identity.ts`), recovery code (`recovery.ts`), encrypted backups (`backup.ts`).
- **Passkeys**: `src/lib/passkeys.ts` (browser), `src/lib/server/webauthn.ts` (challenges, RP/origin config), routes under `src/app/api/passkeys`.
- **Server**: route handlers under `src/app/api/**` wrapped by `apiRoute` in `src/lib/server/http.ts` (CSRF check, uniform errors, no-store). Auth/session helpers in `src/lib/server/auth.ts`; models in `src/lib/server/models.ts`; rate limits in `src/lib/server/rate-limit.ts`.

## Authentication vs vault encryption

These are separate layers. A session proves control of a passkey or password. The keyring lives only in browser memory and comes from:

- password sign-in: password → Argon2id → KEK → unwrap vault and identity envelopes;
- passkey sign-in: passkey assertion → session; if this browser holds the device key, unwrap the wrapped bundle; otherwise the vault stays locked and the password unlocks it;
- recovery: recovery code → unwrap recovery bundle → re-wrap with new password and new recovery code.

## Collections

| Collection | Purpose |
| --- | --- |
| `users` | Account, Argon2id auth hash, KDF params, public identity key, recovery verifier hash, email verification, MFA fields. |
| `encryptionkeyenvelopes` | Password and recovery envelopes (`vault`, `identity`, `recovery`) and share envelopes. |
| `passkeys` | WebAuthn credentials: credential ID, public key, counter, transports, device name, wrapped key bundle. |
| `webauthnchallenges` | Single-use challenges with TTL index. |
| `vaultentries`, `securenotes` | Encrypted items (ciphertext, IV, wrapped item key). |
| `folders` | Encrypted folder metadata per owner (ciphertext, IV, owner id, random folder id, timestamps). Folder names and icons are inside the ciphertext. |
| `families`, `familymembers`, `familyinvitations` | Family groups, roles, hashed single-use invitations with TTL. |
| `sharedcredentials` | Share records linking item, owner, recipient, family. |
| `sessions` | Hashed session tokens, device info, idle/absolute expiry with TTL. |
| `securityevents` | Per-user audit events with 180-day TTL. |
| `mfachallenges`, `ratelimits` | TOTP login challenges and fixed-window rate-limit buckets (TTL). |

## Passkey API

| Route | Auth | Purpose |
| --- | --- | --- |
| `POST /api/passkeys/register/options` | session | Create registration options and challenge. |
| `POST /api/passkeys/register/verify` | session | Verify attestation and store the credential. |
| `POST /api/passkeys/login/options` | public | Create authentication options (no allow-list). |
| `POST /api/passkeys/login/verify` | public | Verify assertion, update counter, create session. |
| `GET /api/passkeys` | session | List the caller's passkeys. |
| `DELETE /api/passkeys/[id]` | session | Remove one of the caller's passkeys. |

## Tests

- Unit: `src/**/*.test.ts` (crypto, password tools, TOTP).
- Integration: `tests/**/*.test.ts` against a running server (`TEST_BASE_URL`, default `http://127.0.0.1:3000`) and MongoDB. `tests/helpers/soft-authenticator.ts` is a software WebAuthn authenticator that produces real "none" attestations and ES256 assertions.
