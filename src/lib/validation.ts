import { z } from "zod";
import { KDF_LIMITS, NOTE_CATEGORIES } from "@/lib/constants";

const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const OBJECT_ID_RE = /^[a-f0-9]{24}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const b64String = (max = 32768) =>
  z.string().min(1).max(max).regex(B64_RE, "Invalid encoding").refine((v) => v.length % 4 === 0, "Invalid encoding");

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);

export const authSecretSchema = z
  .string()
  .length(44, "Invalid authentication value.")
  .regex(B64_RE, "Invalid authentication value.");

export const kdfSchema = z.object({
  salt: b64String(64),
  memoryKiB: z.number().int().min(KDF_LIMITS.memoryKiB.min).max(KDF_LIMITS.memoryKiB.max),
  iterations: z.number().int().min(KDF_LIMITS.iterations.min).max(KDF_LIMITS.iterations.max),
  parallelism: z.number().int().min(KDF_LIMITS.parallelism.min).max(KDF_LIMITS.parallelism.max),
});

/** Decoded byte length of a validated base64 string. Never throws on malformed input. */
function b64ByteLength(value: string): number {
  if (value.length % 4 !== 0 || !value) return -1;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return (value.length / 4) * 3 - padding;
}

export const wrappedKeySchema = z.object({
  ciphertext: b64String(4096).refine((v) => {
    const n = b64ByteLength(v);
    return n >= 16 && n <= 2048;
  }, "Invalid key envelope"),
  iv: b64String(32).refine((v) => b64ByteLength(v) === 12, "Invalid nonce"),
});

export const publicKeyJwkSchema = z.object({
  kty: z.literal("EC"),
  crv: z.literal("P-256"),
  x: z.string().min(20).max(128).regex(B64URL_RE),
  y: z.string().min(20).max(128).regex(B64URL_RE),
  ext: z.boolean().optional(),
});

export const deviceNameSchema = z.string().trim().min(1).max(80).optional();

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: emailSchema,
  authSecret: authSecretSchema,
  kdf: kdfSchema,
  publicKeyJwk: publicKeyJwkSchema,
  wrappedVaultKey: wrappedKeySchema,
  wrappedIdentityKey: wrappedKeySchema,
  wrappedRecoveryBundle: wrappedKeySchema,
  recoveryVerifier: authSecretSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  authSecret: authSecretSchema,
  deviceName: deviceNameSchema,
});

export const mfaVerifySchema = z.object({
  challengeToken: z.string().min(20).max(200).regex(B64URL_RE),
  code: z.string().trim().min(6).max(24),
  deviceName: deviceNameSchema,
});

export const resendVerificationSchema = z.object({ email: emailSchema });

export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200).regex(B64URL_RE) });

export const recoverSchema = z.object({
  email: emailSchema,
  recoveryVerifier: authSecretSchema,
  newAuthSecret: authSecretSchema,
  newKdf: kdfSchema,
  wrappedVaultKey: wrappedKeySchema,
  wrappedIdentityKey: wrappedKeySchema,
  newRecoveryVerifier: authSecretSchema,
  wrappedRecoveryBundle: wrappedKeySchema,
});

const webauthnResponseSchema = z.custom<Record<string, unknown>>(
  (value) => typeof value === "object" && value !== null && !Array.isArray(value),
  "Invalid passkey response.",
);

export const passkeyRegisterOptionsSchema = z.object({
  currentAuthSecret: authSecretSchema,
});

export const passkeyRegisterVerifySchema = z.object({
  response: webauthnResponseSchema,
  wrappedBundle: wrappedKeySchema,
  deviceName: deviceNameSchema,
});

export const passkeyLoginVerifySchema = z.object({
  response: webauthnResponseSchema,
  deviceName: deviceNameSchema,
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
});

export const changePasswordSchema = z.object({
  currentAuthSecret: authSecretSchema,
  newAuthSecret: authSecretSchema,
  newKdf: kdfSchema,
  wrappedVaultKey: wrappedKeySchema,
  wrappedIdentityKey: wrappedKeySchema,
});

export const regenerateRecoverySchema = z.object({
  currentAuthSecret: authSecretSchema,
  recoveryVerifier: authSecretSchema,
  wrappedRecoveryBundle: wrappedKeySchema,
});

export const deleteAccountSchema = z.object({ currentAuthSecret: authSecretSchema });

export const mfaEnableSchema = z.object({ code: z.string().trim().min(6).max(8) });

export const mfaDisableSchema = z.object({
  currentAuthSecret: authSecretSchema,
  code: z.string().trim().min(6).max(24),
});

export const itemIdSchema = z.string().regex(UUID_RE, "Invalid item id.");

const ciphertextSchema = b64String(65536).refine((v) => {
  const n = b64ByteLength(v);
  return n >= 17 && n <= 48 * 1024;
}, "Invalid payload");
const ivSchema = b64String(32).refine((v) => b64ByteLength(v) === 12, "Invalid nonce");

export const createVaultSchema = z.object({
  id: itemIdSchema,
  ciphertext: ciphertextSchema,
  iv: ivSchema,
  wrappedKey: wrappedKeySchema,
});

export const updateVaultSchema = z.object({ ciphertext: ciphertextSchema, iv: ivSchema });

export const shareEnvelopeSchema = z.object({
  ephemeralPublicKey: publicKeyJwkSchema,
  salt: b64String(32).refine((v) => b64ByteLength(v) === 16, "Invalid salt"),
  iv: ivSchema,
  ciphertext: b64String(512).refine((v) => b64ByteLength(v) === 48, "Invalid share envelope"),
});

export const updateSharesSchema = z.object({
  ciphertext: ciphertextSchema,
  iv: ivSchema,
  wrappedKey: wrappedKeySchema,
  shares: z
    .array(z.object({ recipientId: z.string().regex(OBJECT_ID_RE), envelope: shareEnvelopeSchema }))
    .max(50)
    .refine((arr) => new Set(arr.map((s) => s.recipientId)).size === arr.length, "Duplicate recipients"),
});

export const createNoteSchema = createVaultSchema;
export const updateNoteSchema = updateVaultSchema;

export const createFolderSchema = z.object({
  id: itemIdSchema,
  ciphertext: ciphertextSchema,
  iv: ivSchema,
});

export const updateFolderSchema = z.object({ ciphertext: ciphertextSchema, iv: ivSchema });

export const createFamilySchema = z.object({
  name: z.string().trim().min(1, "Enter a family name.").max(60),
});

export const familyInviteSchema = z.object({
  email: z.union([emailSchema, z.literal("")]).optional(),
});

export const joinFamilySchema = z.object({ token: z.string().min(20).max(200).regex(B64URL_RE) });

export const objectIdSchema = z.string().regex(OBJECT_ID_RE);

/** Client-side form validation. Kept in the same module so messages stay consistent. */
export const accountPasswordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(256, "Use 256 characters or fewer.");

export const clientRegisterSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name.").max(80, "Use 80 characters or fewer."),
    email: emailSchema,
    password: accountPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const clientPasswordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: accountPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "New passwords do not match.",
    path: ["confirmPassword"],
  });

export const clientRecoverSchema = z
  .object({
    email: emailSchema,
    recoveryCode: z.string().trim().min(10, "Enter your recovery code."),
    newPassword: accountPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const clientNoteSchema = z.object({
  title: z.string().trim().min(1, "Give this note a title.").max(120, "Use 120 characters or fewer."),
  content: z.string().max(50000, "Note is too long."),
  category: z.enum(NOTE_CATEGORIES),
  tags: z.array(z.string().trim().min(1).max(30)).max(12),
  favorite: z.boolean(),
});

export function flattenZodError(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
