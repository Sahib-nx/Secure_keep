export type KdfParams = {
  salt: string;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
};

export type WrappedKey = {
  ciphertext: string;
  iv: string;
};

export type ShareEnvelope = {
  ephemeralPublicKey: JsonWebKey;
  salt: string;
  iv: string;
  ciphertext: string;
};

export type KeyEnvelopes = {
  vault: WrappedKey;
  identity: WrappedKey;
};

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  createdAt: string;
};

export type SessionInfo = {
  id: string;
  deviceName: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
};

export type VaultPayload = {
  name: string;
  url: string;
  username: string;
  password: string;
  notes: string;
  /** Folder id inside the encrypted payload. Missing or unknown ids mean Uncategorized. */
  folderId?: string | null;
  /** Legacy free-text folder from older builds. Never used for grouping. */
  folder?: string;
  tags: string[];
  favorite: boolean;
};

export type FolderDTO = {
  id: string;
  ciphertext: string;
  iv: string;
  createdAt: string;
  updatedAt: string;
};

export type FolderPayload = {
  name: string;
  icon: string;
};

export type DecryptedFolder = {
  id: string;
  name: string;
  icon: string;
  createdAt: string;
  updatedAt: string;
};

export type NotePayload = {
  title: string;
  content: string;
  category: string;
  tags: string[];
  favorite: boolean;
};

export type VaultEntryDTO = {
  id: string;
  ciphertext: string;
  iv: string;
  wrappedKey: WrappedKey;
  createdAt: string;
  updatedAt: string;
};

export type SecureNoteDTO = {
  id: string;
  ciphertext: string;
  iv: string;
  wrappedKey: WrappedKey;
  createdAt: string;
  updatedAt: string;
};

export type DecryptedEntry = VaultPayload & {
  id: string;
  createdAt: string;
  updatedAt: string;
  wrappedKey: WrappedKey;
};

export type DecryptedNote = NotePayload & {
  id: string;
  createdAt: string;
  updatedAt: string;
  wrappedKey: WrappedKey;
};

export type ShareRecipient = {
  recipientId: string;
  name: string;
  email: string;
  sharedAt: string;
};

export type SharedByMeEntry = {
  entryId: string;
  shares: ShareRecipient[];
};

export type SharedWithMeDTO = {
  shareId: string;
  entryId: string;
  owner: { id: string; name: string };
  ciphertext: string;
  iv: string;
  envelope: ShareEnvelope;
  sharedAt: string;
  updatedAt: string;
};

export type DecryptedSharedEntry = VaultPayload & {
  shareId: string;
  entryId: string;
  ownerId: string;
  ownerName: string;
  sharedAt: string;
  updatedAt: string;
};

export type FamilyRole = "owner" | "member";

export type FamilyMemberInfo = {
  userId: string;
  name: string;
  email: string;
  role: FamilyRole;
  joinedAt: string;
  publicKeyJwk: JsonWebKey;
};

export type FamilyInviteInfo = {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
};

export type FamilyInfo = {
  family: { id: string; name: string; ownerId: string; createdAt: string } | null;
  role: FamilyRole | null;
  members: FamilyMemberInfo[];
  invites: FamilyInviteInfo[];
};

export type SecurityEventInfo = {
  id: string;
  type: string;
  message: string;
  createdAt: string;
};

export type AuthResponse = {
  user: PublicUser;
  envelopes: KeyEnvelopes;
};

export type PasskeyInfo = {
  id: string;
  credentialId: string;
  deviceName: string;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
  deviceKeyStored: boolean;
};

export type PasskeyLoginResponse = AuthResponse & {
  passkey?: {
    id: string;
    credentialId: string;
    wrappedBundle: WrappedKey | null;
  };
};

export type LoginResponse =
  | { mfaRequired: true; challengeToken: string }
  | (AuthResponse & { mfaRequired: false });

export type ApiErrorBody = { error: string; code?: string };
