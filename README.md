# Secure Keep

Secure Keep is a mobile-first, zero-knowledge-style password manager for families. Each person has a private encrypted vault. Sharing is explicit, per item, and revocable. The server stores ciphertext, encrypted key envelopes, and the minimum metadata needed to sign users in and route shares.

> Status: feature-complete reference implementation with automated tests. It has **not** had an independent security audit and is **not** declared production-ready. See [docs/SECURITY.md](docs/SECURITY.md) and [docs/MANUAL_SECURITY_TESTING.md](docs/MANUAL_SECURITY_TESTING.md) before any real deployment.

## What is included

- Marketing landing page, registration with recovery kit, email verification, sign-in, sign-out.
- Passkey (WebAuthn) sign-in and registration with fingerprint, face recognition, screen lock, or security key where the device supports it. Multiple passkeys per account, device list, and removal in Security Center. Passkeys sign you in; the vault key stays wrapped by a local device key, so the server never receives it. A passkey on a new device still needs the password once to unlock the vault.
- Recovery with the recovery code restores the same vault key, sets a new password, rotates the recovery code, removes old passkeys and sessions, and resets two-factor authentication.
- Private vault for credentials and secure notes, folders, tags, favorites, search, local password strength checks, and a password/passphrase generator.
- Encrypted folders: create, rename, delete, and move credentials in or out. Folder names and icons are encrypted on the device with the Vault Key. Credentials without a folder stay in Uncategorized. Deleting a folder never deletes credentials. Folders are private and are never shared with family members or with shared items.
- Family groups with owner/member roles, single-use invite links, per-recipient key envelopes, and share revocation with item-key rotation.
- Security Center (local analysis, recommendations, security events), session management, profile, password change (key re-wrapping), TOTP MFA with backup codes, recovery-kit regeneration, encrypted backup export/import with preview, and account deletion.
- Mobile bottom navigation, tablet rail, desktop sidebar, light and dark themes.

## Tech stack

Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, Radix/shadcn-style local components, MongoDB + Mongoose, Zod, Web Crypto API, `hash-wasm` (browser Argon2id), `argon2` (server hashing), `@simplewebauthn/server` + `@simplewebauthn/browser` (passkeys), Vitest.

## Local setup

```bash
npm install
cp .env.example .env.local   # then fill in values; see below
npm run db:local             # local MongoDB on 127.0.0.1:27017, data in .data/mongodb
npm run dev                  # http://localhost:3000
```

For local use only, set `EMAIL_DELIVERY=inline` and open the app at `http://localhost:3000` (passkeys work on localhost without HTTPS; other hostnames need HTTPS). Set `APP_URL=http://localhost:3000` so passkey origin checks match the browser address. The verification link is then shown in the UI. Generate `APP_SECRET` with `openssl rand -base64 48`.

Production build:

```bash
npm run build
npm start
```

Required in production: `MONGODB_URI`, `APP_SECRET`, `APP_URL` (canonical HTTPS origin), and either (`RESEND_API_KEY` + `EMAIL_FROM`) or another delivery path you implement. If `APP_URL` is missing or wrong, browser mutations are rejected by the Origin check and email links point at the wrong host.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string. |
| `APP_SECRET` | Long random server secret. Never reuse across environments. |
| `APP_URL` | Canonical public origin, e.g. `https://vault.example.com`. Required in production and behind host-rewriting proxies. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Resend email delivery. If both are set, verification and invite emails are sent. |
| `EMAIL_DELIVERY` | `inline` returns verification links in the API response. Local development/testing only. |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Next.js development server. |
| `npm run build` / `npm start` | Production build and server. |
| `npm run typecheck` | TypeScript check. |
| `npm test` | Unit tests for crypto, password tools, and TOTP. |
| `npm run test:integration` | Live API security/integration suite (passkeys, recovery rotation, isolation, family sharing). Needs MongoDB and a running server. Defaults: `mongodb://127.0.0.1:27017/hearth` and `http://127.0.0.1:3000`; set `TEST_BASE_URL` to test another address. |
| `npm run db:local` | Local MongoDB for development. |

Integration tests use a unique `X-Forwarded-For` per run so each run gets its own rate-limit buckets. They create uniquely named test accounts and do not delete all data they create.

## Documentation

- [Architecture, threat model, schema, UI plan](docs/ARCHITECTURE.md)
- [Security and recovery model, deployment notes, limitations](docs/SECURITY.md)
- [Manual security-testing plan](docs/MANUAL_SECURITY_TESTING.md)
