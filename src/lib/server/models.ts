import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { KdfParams, WrappedKey } from "@/lib/types";

export type UserRecord = {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  kdf: KdfParams;
  publicKeyJwk: JsonWebKey;
  recoveryVerifierHash: string;
  emailVerified: boolean;
  verificationTokenHash?: string | null;
  verificationExpiresAt?: Date | null;
  mfaEnabled: boolean;
  mfaSecretEncrypted?: string | null;
  mfaPendingSecretEncrypted?: string | null;
  mfaBackupCodeHashes: string[];
  createdAt: Date;
  updatedAt: Date;
};

const kdfSchema = new Schema<KdfParams>(
  {
    salt: { type: String, required: true },
    memoryKiB: { type: Number, required: true },
    iterations: { type: Number, required: true },
    parallelism: { type: Number, required: true },
  },
  { _id: false },
);

const wrappedKeySchema = new Schema<WrappedKey>(
  {
    ciphertext: { type: String, required: true },
    iv: { type: String, required: true },
  },
  { _id: false },
);

const userSchema = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    kdf: { type: kdfSchema, required: true },
    publicKeyJwk: { type: Schema.Types.Mixed, required: true },
    recoveryVerifierHash: { type: String, required: true, select: false },
    emailVerified: { type: Boolean, default: false },
    verificationTokenHash: { type: String, default: null, select: false },
    verificationExpiresAt: { type: Date, default: null, select: false },
    mfaEnabled: { type: Boolean, default: false },
    mfaSecretEncrypted: { type: String, default: null, select: false },
    mfaPendingSecretEncrypted: { type: String, default: null, select: false },
    mfaBackupCodeHashes: { type: [String], default: [], select: false },
  },
  { timestamps: true, collection: "users" },
);

export type VaultEntryRecord = {
  _id: string;
  ownerId: Types.ObjectId;
  ciphertext: string;
  iv: string;
  wrappedKey: WrappedKey;
  createdAt: Date;
  updatedAt: Date;
};

const vaultEntrySchema = new Schema<VaultEntryRecord>(
  {
    _id: { type: String, required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ciphertext: { type: String, required: true },
    iv: { type: String, required: true },
    wrappedKey: { type: wrappedKeySchema, required: true },
  },
  { timestamps: true, collection: "vaultentries", versionKey: false },
);
vaultEntrySchema.index({ ownerId: 1, updatedAt: -1 });

/** Encrypted folder metadata. The server never sees the folder name or icon. */
export type FolderRecord = {
  _id: string;
  ownerId: Types.ObjectId;
  ciphertext: string;
  iv: string;
  createdAt: Date;
  updatedAt: Date;
};

const folderSchema = new Schema<FolderRecord>(
  {
    _id: { type: String, required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ciphertext: { type: String, required: true },
    iv: { type: String, required: true },
  },
  { timestamps: true, collection: "folders", versionKey: false },
);
folderSchema.index({ ownerId: 1, createdAt: 1 });

export type SecureNoteRecord = VaultEntryRecord;

const secureNoteSchema = new Schema<SecureNoteRecord>(
  {
    _id: { type: String, required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ciphertext: { type: String, required: true },
    iv: { type: String, required: true },
    wrappedKey: { type: wrappedKeySchema, required: true },
  },
  { timestamps: true, collection: "securenotes", versionKey: false },
);
secureNoteSchema.index({ ownerId: 1, updatedAt: -1 });

export type FamilyRecord = {
  _id: Types.ObjectId;
  name: string;
  ownerId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

const familySchema = new Schema<FamilyRecord>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "families" },
);
familySchema.index({ ownerId: 1 });

export type FamilyMemberRecord = {
  _id: Types.ObjectId;
  familyId: Types.ObjectId;
  userId: Types.ObjectId;
  role: "owner" | "member";
  joinedAt: Date;
};

const familyMemberSchema = new Schema<FamilyMemberRecord>(
  {
    familyId: { type: Schema.Types.ObjectId, ref: "Family", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    role: { type: String, enum: ["owner", "member"], required: true },
    joinedAt: { type: Date, default: () => new Date() },
  },
  { collection: "familymembers" },
);
familyMemberSchema.index({ familyId: 1 });

export type FamilyInvitationRecord = {
  _id: Types.ObjectId;
  familyId: Types.ObjectId;
  tokenHash: string;
  email: string;
  createdBy: Types.ObjectId;
  expiresAt: Date;
  usedAt?: Date | null;
  usedBy?: Types.ObjectId | null;
  createdAt: Date;
};

const familyInvitationSchema = new Schema<FamilyInvitationRecord>(
  {
    familyId: { type: Schema.Types.ObjectId, ref: "Family", required: true },
    tokenHash: { type: String, required: true, unique: true },
    email: { type: String, default: "", maxlength: 254 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    usedBy: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "familyinvitations" },
);
familyInvitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
familyInvitationSchema.index({ familyId: 1 });

export type SharedCredentialRecord = {
  _id: Types.ObjectId;
  vaultEntryId: string;
  ownerId: Types.ObjectId;
  recipientId: Types.ObjectId;
  familyId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

const sharedCredentialSchema = new Schema<SharedCredentialRecord>(
  {
    vaultEntryId: { type: String, required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    familyId: { type: Schema.Types.ObjectId, ref: "Family", required: true },
  },
  { timestamps: true, collection: "sharedcredentials" },
);
sharedCredentialSchema.index({ vaultEntryId: 1, recipientId: 1 }, { unique: true });
sharedCredentialSchema.index({ recipientId: 1, familyId: 1 });
sharedCredentialSchema.index({ ownerId: 1 });

export type EncryptionKeyEnvelopeRecord = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  kind: "vault" | "identity" | "recovery" | "share";
  ciphertext: string;
  iv: string;
  ownerId?: Types.ObjectId;
  recipientId?: Types.ObjectId;
  vaultEntryId?: string;
  sharedCredentialId?: Types.ObjectId;
  ephemeralPublicKey?: JsonWebKey;
  salt?: string;
  createdAt: Date;
  updatedAt: Date;
};

const envelopeSchema = new Schema<EncryptionKeyEnvelopeRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["vault", "identity", "recovery", "share"], required: true },
    ciphertext: { type: String, required: true },
    iv: { type: String, required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User" },
    recipientId: { type: Schema.Types.ObjectId, ref: "User" },
    vaultEntryId: { type: String },
    sharedCredentialId: { type: Schema.Types.ObjectId, ref: "SharedCredential" },
    ephemeralPublicKey: { type: Schema.Types.Mixed },
    salt: { type: String },
  },
  { timestamps: true, collection: "encryptionkeyenvelopes" },
);
envelopeSchema.index({ userId: 1, kind: 1 });
envelopeSchema.index({ sharedCredentialId: 1 }, { unique: true, sparse: true });
envelopeSchema.index({ ownerId: 1 });

export type SessionRecord = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  deviceName: string;
  userAgent: string;
  ipHash: string;
  lastSeenAt: Date;
  expiresAt: Date;
  createdAt: Date;
};

const sessionSchema = new Schema<SessionRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true, unique: true },
    deviceName: { type: String, required: true, maxlength: 80 },
    userAgent: { type: String, required: true, maxlength: 300 },
    ipHash: { type: String, required: true },
    lastSeenAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "sessions" },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1 });

export type SecurityEventRecord = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  type: string;
  message: string;
  meta: Record<string, unknown>;
  createdAt: Date;
};

const securityEventSchema = new Schema<SecurityEventRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, required: true, maxlength: 60 },
    message: { type: String, required: true, maxlength: 240 },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "securityevents" },
);
securityEventSchema.index({ userId: 1, createdAt: -1 });
securityEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180 });

type RateLimitRecord = { _id: Types.ObjectId; bucketKey: string; count: number; expiresAt: Date };
const rateLimitSchema = new Schema<RateLimitRecord>(
  {
    bucketKey: { type: String, required: true, unique: true },
    count: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { collection: "ratelimits" },
);
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

type MfaChallengeRecord = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  attempts: number;
  expiresAt: Date;
  createdAt: Date;
};
const mfaChallengeSchema = new Schema<MfaChallengeRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true, unique: true },
    attempts: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "mfachallenges" },
);
mfaChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type PasskeyCredentialRecord = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: string[];
  deviceName: string;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  wrappedBundle: WrappedKey | null;
  createdAt: Date;
  lastUsedAt: Date | null;
};

const passkeyCredentialSchema = new Schema<PasskeyCredentialRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    credentialId: { type: String, required: true, unique: true, maxlength: 512 },
    publicKey: { type: String, required: true, maxlength: 2048 },
    counter: { type: Number, required: true, default: 0 },
    transports: { type: [String], default: [] },
    deviceName: { type: String, required: true, maxlength: 80 },
    deviceType: { type: String, enum: ["singleDevice", "multiDevice"], required: true },
    backedUp: { type: Boolean, default: false },
    wrappedBundle: {
      type: wrappedKeySchema,
      default: null,
    },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "passkeys" },
);
passkeyCredentialSchema.index({ userId: 1 });

export type WebAuthnChallengeRecord = {
  _id: Types.ObjectId;
  challenge: string;
  type: "registration" | "authentication";
  userId?: Types.ObjectId | null;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
};

const webAuthnChallengeSchema = new Schema<WebAuthnChallengeRecord>(
  {
    challenge: { type: String, required: true, unique: true, maxlength: 256 },
    type: { type: String, enum: ["registration", "authentication"], required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "webauthnchallenges" },
);
webAuthnChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

function getModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema);
}

export const User = getModel<UserRecord>("User", userSchema);
export const VaultEntry = getModel<VaultEntryRecord>("VaultEntry", vaultEntrySchema);
export const Folder = getModel<FolderRecord>("Folder", folderSchema);
export const SecureNote = getModel<SecureNoteRecord>("SecureNote", secureNoteSchema);
export const Family = getModel<FamilyRecord>("Family", familySchema);
export const FamilyMember = getModel<FamilyMemberRecord>("FamilyMember", familyMemberSchema);
export const FamilyInvitation = getModel<FamilyInvitationRecord>("FamilyInvitation", familyInvitationSchema);
export const SharedCredential = getModel<SharedCredentialRecord>("SharedCredential", sharedCredentialSchema);
export const EncryptionKeyEnvelope = getModel<EncryptionKeyEnvelopeRecord>(
  "EncryptionKeyEnvelope",
  envelopeSchema,
);
export const SessionModel = getModel<SessionRecord>("Session", sessionSchema);
export const SecurityEvent = getModel<SecurityEventRecord>("SecurityEvent", securityEventSchema);
export const RateLimit = getModel<RateLimitRecord>("RateLimit", rateLimitSchema);
export const MfaChallenge = getModel<MfaChallengeRecord>("MfaChallenge", mfaChallengeSchema);
export const PasskeyCredential = getModel<PasskeyCredentialRecord>("PasskeyCredential", passkeyCredentialSchema);
export const WebAuthnChallenge = getModel<WebAuthnChallengeRecord>("WebAuthnChallenge", webAuthnChallengeSchema);
