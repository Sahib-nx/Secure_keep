import { randomBytes, createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MongoClient } from "mongodb";

export const BASE_URL = (process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
export const ORIGIN = new URL(BASE_URL).origin;

/** Unique IP per test run, so rate-limit buckets from earlier runs do not interfere. */
const TEST_IP = `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.${randomBytes(1)[0]}`;

export type ApiResult = { status: number; json: any; cookie?: string };

export async function api(
  path: string,
  opts: { method?: string; body?: unknown; cookie?: string } = {},
): Promise<ApiResult> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json", "x-forwarded-for": TEST_IP };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET" && method !== "HEAD") headers.Origin = ORIGIN;
  if (opts.cookie) headers.Cookie = opts.cookie;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  const setCookie = res.headers.get("set-cookie");
  const match = setCookie?.match(/hearth_session=([^;]+)/);
  return { status: res.status, json, cookie: match ? `hearth_session=${match[1]}` : undefined };
}

function b64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function makeEnvelope() {
  return {
    ciphertext: randomBytes(48).toString("base64"),
    iv: randomBytes(12).toString("base64"),
  };
}

export async function makeIdentityJwk() {
  const pair = (await globalThis.crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  )) as CryptoKeyPair;
  const jwk = await globalThis.crypto.subtle.exportKey("jwk", pair.publicKey);
  return { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y };
}

export type TestUser = { email: string; authSecret: string; cookie: string; userId: string };

export async function registerVerifiedUser(prefix: string): Promise<TestUser> {
  const email = `${prefix}-${randomBytes(6).toString("hex")}@example.com`;
  const authSecret = randomBytes(32).toString("base64");
  const recoveryVerifier = randomBytes(32).toString("base64");
  const publicKeyJwk = await makeIdentityJwk();

  const reg = await api("/api/auth/register", {
    method: "POST",
    body: {
      name: `Test ${prefix}`,
      email,
      authSecret,
      kdf: { salt: randomBytes(16).toString("base64"), memoryKiB: 65536, iterations: 3, parallelism: 1 },
      publicKeyJwk,
      wrappedVaultKey: makeEnvelope(),
      wrappedIdentityKey: makeEnvelope(),
      wrappedRecoveryBundle: makeEnvelope(),
      recoveryVerifier,
    },
  });
  if (reg.status !== 201) throw new Error(`register failed: ${reg.status} ${JSON.stringify(reg.json)}`);

  const verificationUrl: string = reg.json.verificationUrl;
  if (!verificationUrl) throw new Error("Expected inline verification link in development");
  const token = new URL(verificationUrl).searchParams.get("token") ?? "";
  const verify = await api("/api/auth/verify-email", { method: "POST", body: { token } });
  if (verify.status !== 200) throw new Error(`verify failed: ${verify.status} ${JSON.stringify(verify.json)}`);

  const login = await api("/api/auth/login", { method: "POST", body: { email, authSecret } });
  if (login.status !== 200 || !login.cookie) throw new Error(`login failed: ${login.status} ${JSON.stringify(login.json)}`);
  return { email, authSecret, cookie: login.cookie, userId: login.json.user.id };
}

/** Reads the test database URI from .env.local (when present) or the local default. */
export function databaseUri(): string {
  const envPath = resolve(process.cwd(), ".env.local");
  if (existsSync(envPath)) {
    const text = readFileSync(envPath, "utf8");
    const match = text.match(/^MONGODB_URI=(.+)$/m);
    if (match) return match[1].trim();
  }
  return process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/hearth";
}

export function expireChallenge(challenge: string): Promise<unknown> {
  return (async () => {
    const client = new MongoClient(databaseUri());
    await client.connect();
    try {
      const dbName = new URL(databaseUri()).pathname.replace(/^\//, "") || "hearth";
      const result = await client
        .db(dbName)
        .collection("webauthnchallenges")
        .updateOne({ challenge }, { $set: { expiresAt: new Date(Date.now() - 60_000) } });
      return result;
    } finally {
      await client.close();
    }
  })();
}

export function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
