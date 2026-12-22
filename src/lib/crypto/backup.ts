import { z } from "zod";
import { decryptJson, encryptJson, importAesKey } from "./aes";
import { bytesToBase64, randomBytes } from "./encoding";
import { deriveArgon2 } from "./kdf";

export const BACKUP_FORMAT = "hearth-backup";
export const BACKUP_VERSION = 1;

export const BACKUP_KDF = { memoryKiB: 65536, iterations: 3, parallelism: 1 } as const;

export type BackupEntry = {
  name: string;
  url: string;
  username: string;
  password: string;
  notes: string;
  folder: string;
  tags: string[];
  favorite: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type BackupNote = {
  title: string;
  content: string;
  category: string;
  tags: string[];
  favorite: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type BackupPayload = {
  format: "hearth-backup-payload";
  version: 1;
  exportedAt: string;
  entries: BackupEntry[];
  notes: BackupNote[];
};

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  kdf: { salt: string; memoryKiB: number; iterations: number; parallelism: number };
  ciphertext: string;
  iv: string;
};

const backupFileSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  createdAt: z.string().min(10).max(40),
  kdf: z.object({
    salt: z.string().min(16).max(64),
    memoryKiB: z.number().int().min(32768).max(131072),
    iterations: z.number().int().min(2).max(6),
    parallelism: z.number().int().min(1).max(2),
  }),
  ciphertext: z.string().min(16).max(20_000_000),
  iv: z.string().min(12).max(32),
});

const entrySchema = z.object({
  name: z.string().max(200),
  url: z.string().max(2048),
  username: z.string().max(500),
  password: z.string().max(2048),
  notes: z.string().max(20000),
  folder: z.string().max(100),
  tags: z.array(z.string().max(60)).max(30),
  favorite: z.boolean(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

const noteSchema = z.object({
  title: z.string().max(200),
  content: z.string().max(100000),
  category: z.string().max(60),
  tags: z.array(z.string().max(60)).max(30),
  favorite: z.boolean(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

const payloadSchema = z.object({
  format: z.literal("hearth-backup-payload"),
  version: z.literal(1),
  exportedAt: z.string(),
  entries: z.array(entrySchema).max(5000),
  notes: z.array(noteSchema).max(5000),
});

function backupAad(salt: string): string {
  return `hearth:backup:v1:${salt}`;
}

/** Creates a self-contained encrypted backup. Nothing in the file is plaintext. */
export async function createBackupFile(
  passphrase: string,
  data: { entries: BackupEntry[]; notes: BackupNote[] },
): Promise<BackupFile> {
  if (passphrase.length < 10) throw new Error("Backup passphrase must be at least 10 characters.");
  const salt = bytesToBase64(randomBytes(16));
  const createdAt = new Date().toISOString();
  const keyBytes = await deriveArgon2(passphrase, decodeSalt(salt), 32, BACKUP_KDF);
  const key = await importAesKey(keyBytes);
  keyBytes.fill(0);
  const payload: BackupPayload = {
    format: "hearth-backup-payload",
    version: 1,
    exportedAt: createdAt,
    entries: data.entries,
    notes: data.notes,
  };
  const cipher = await encryptJson(key, payload, backupAad(salt));
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt,
    kdf: { salt, ...BACKUP_KDF },
    ciphertext: cipher.ciphertext,
    iv: cipher.iv,
  };
}

/** Decrypts and verifies a backup file. Throws a generic error for a wrong passphrase or tampering. */
export async function openBackupFile(input: unknown, passphrase: string): Promise<BackupPayload> {
  const parsedFile = backupFileSchema.safeParse(input);
  if (!parsedFile.success) throw new Error("This is not a valid Secure Keep backup file.");
  const file = parsedFile.data;
  try {
    const keyBytes = await deriveArgon2(passphrase, decodeSalt(file.kdf.salt), 32, file.kdf);
    const key = await importAesKey(keyBytes);
    keyBytes.fill(0);
    const payload = await decryptJson<unknown>(
      key,
      { ciphertext: file.ciphertext, iv: file.iv },
      backupAad(file.kdf.salt),
    );
    const parsedPayload = payloadSchema.safeParse(payload);
    if (!parsedPayload.success) throw new Error("Invalid payload");
    return parsedPayload.data;
  } catch {
    throw new Error("Could not open the backup. The passphrase is wrong or the file is damaged.");
  }
}

function decodeSalt(salt: string): Uint8Array {
  const binary = atob(salt);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  if (out.byteLength !== 16) throw new Error("Invalid backup salt");
  return out;
}
