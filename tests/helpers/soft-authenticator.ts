/**
 * Minimal software WebAuthn authenticator for automated tests.
 * It builds real "none" attestations and ES256 assertions, so the server
 * verifies them with the actual @simplewebauthn/server code path.
 */

type Cbor = number | string | boolean | Uint8Array | Cbor[] | Map<string | number, Cbor>;

const encoder = new TextEncoder();

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function head(major: number, value: number): Uint8Array {
  const m = major << 5;
  if (value < 24) return Uint8Array.from([m | value]);
  if (value < 0x100) return Uint8Array.from([m | 24, value]);
  if (value < 0x10000) return Uint8Array.from([m | 25, (value >> 8) & 0xff, value & 0xff]);
  const out = new Uint8Array(5);
  out[0] = m | 26;
  new DataView(out.buffer).setUint32(1, value);
  return out;
}

function cbor(value: Cbor): Uint8Array {
  if (typeof value === "number") {
    if (value >= 0) return head(0, value);
    return head(1, -1 - value);
  }
  if (typeof value === "string") {
    const bytes = encoder.encode(value);
    return concatBytes([head(3, bytes.length), bytes]);
  }
  if (typeof value === "boolean") return Uint8Array.from([value ? 0xf5 : 0xf4]);
  if (value instanceof Uint8Array) return concatBytes([head(2, value.length), value]);
  if (Array.isArray(value)) return concatBytes([head(4, value.length), ...value.map(cbor)]);
  const parts: Uint8Array[] = [head(5, value.size)];
  for (const [k, v] of value) parts.push(cbor(k), cbor(v));
  return concatBytes(parts);
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function fromBase64Url(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, "base64url"));
}

function pad32(bytes: Uint8Array): Uint8Array {
  if (bytes.length === 32) return bytes;
  const out = new Uint8Array(32);
  out.set(bytes, 32 - bytes.length);
  return out;
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer));
}

function rawSignatureToDer(raw: Uint8Array): Uint8Array {
  const trim = (part: Uint8Array): Uint8Array<ArrayBufferLike> => {
    let i = 0;
    while (i < part.length - 1 && part[i] === 0) i += 1;
    let trimmed: Uint8Array<ArrayBufferLike> = part.slice(i);
    if (trimmed[0] & 0x80) trimmed = concatBytes([Uint8Array.from([0]), trimmed]);
    return trimmed;
  };
  const encodeInt = (part: Uint8Array): Uint8Array => {
    const v = trim(part);
    return concatBytes([Uint8Array.from([0x02, v.length]), v]);
  };
  const body = concatBytes([encodeInt(raw.slice(0, 32)), encodeInt(raw.slice(32, 64))]);
  return concatBytes([Uint8Array.from([0x30, body.length]), body]);
}

export class SoftAuthenticator {
  private constructor(
    private readonly privateKey: CryptoKey,
    private readonly x: Uint8Array,
    private readonly y: Uint8Array,
    readonly credentialId: Uint8Array,
  ) {}

  private counter = 0;
  private synced = false;

  static async create(): Promise<SoftAuthenticator> {
    const pair = (await globalThis.crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const jwk = await globalThis.crypto.subtle.exportKey("jwk", pair.publicKey);
    if (!jwk.x || !jwk.y) throw new Error("Missing JWK coordinates");
    const id = new Uint8Array(20);
    globalThis.crypto.getRandomValues(id);
    return new SoftAuthenticator(pair.privateKey, pad32(fromBase64Url(jwk.x)), pad32(fromBase64Url(jwk.y)), id);
  }

  get credentialIdBase64Url(): string {
    return toBase64Url(this.credentialId);
  }

  private coseKey(): Uint8Array {
    return cbor(
      new Map<string | number, Cbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, this.x],
        [-3, this.y],
      ]),
    );
  }

  async registrationResponse(opts: { challenge: string; origin: string; rpId: string; backedUp?: boolean }) {
    this.synced = Boolean(opts.backedUp);
    const rpIdHash = await sha256(encoder.encode(opts.rpId));
    // UP | UV | AT, plus BE | BS for a synced (multi-device) passkey.
    const flags = 0x45 | (this.synced ? 0x18 : 0);
    const counter = new Uint8Array(4);
    const aaguid = new Uint8Array(16);
    const idLen = new Uint8Array([(this.credentialId.length >> 8) & 0xff, this.credentialId.length & 0xff]);
    const authData = concatBytes([
      rpIdHash,
      Uint8Array.from([flags]),
      counter,
      aaguid,
      idLen,
      this.credentialId,
      this.coseKey(),
    ]);
    const attestationObject = cbor(
      new Map<string | number, Cbor>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ]),
    );
    const clientDataJSON = encoder.encode(
      JSON.stringify({ type: "webauthn.create", challenge: opts.challenge, origin: opts.origin, crossOrigin: false }),
    );
    return {
      id: toBase64Url(this.credentialId),
      rawId: toBase64Url(this.credentialId),
      type: "public-key",
      response: {
        clientDataJSON: toBase64Url(clientDataJSON),
        attestationObject: toBase64Url(attestationObject),
        transports: ["internal"],
      },
      authenticatorAttachment: "platform",
      clientExtensionResults: {},
    };
  }

  async authenticationResponse(opts: { challenge: string; origin: string; rpId: string; counter?: number }) {
    // A counter override lets tests emulate synced passkeys that report 0 or a
    // non-increasing value, and single-device rollback attempts.
    this.counter = opts.counter ?? this.counter + 1;
    const rpIdHash = await sha256(encoder.encode(opts.rpId));
    const counterBytes = new Uint8Array(4);
    new DataView(counterBytes.buffer).setUint32(0, this.counter);
    // UP | UV, plus BE | BS for a synced passkey so authenticator flags stay consistent.
    const authData = concatBytes([rpIdHash, Uint8Array.from([0x05 | (this.synced ? 0x18 : 0)]), counterBytes]);
    const clientDataJSON = encoder.encode(
      JSON.stringify({ type: "webauthn.get", challenge: opts.challenge, origin: opts.origin, crossOrigin: false }),
    );
    const clientDataHash = await sha256(clientDataJSON);
    const signed = concatBytes([authData, clientDataHash]);
    const rawSignature = new Uint8Array(
      await globalThis.crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        this.privateKey,
        signed.buffer.slice(signed.byteOffset, signed.byteOffset + signed.byteLength) as ArrayBuffer,
      ),
    );
    return {
      id: toBase64Url(this.credentialId),
      rawId: toBase64Url(this.credentialId),
      type: "public-key",
      response: {
        clientDataJSON: toBase64Url(clientDataJSON),
        authenticatorData: toBase64Url(authData),
        signature: toBase64Url(rawSignatureToDer(rawSignature)),
      },
      authenticatorAttachment: "platform",
      clientExtensionResults: {},
    };
  }
}
