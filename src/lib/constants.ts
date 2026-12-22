export const APP_NAME = "Secure Keep";

export const NOTE_CATEGORIES = [
  "Personal",
  "Recovery",
  "Finance",
  "Medical",
  "Family",
  "Work",
  "Other",
] as const;

export const FOLDER_ICON_IDS = [
  "folder",
  "briefcase",
  "users",
  "credit-card",
  "shopping-bag",
  "graduation-cap",
  "gamepad-2",
  "heart",
  "globe",
  "key",
  "star",
  "home",
] as const;
export type FolderIconId = (typeof FOLDER_ICON_IDS)[number];
export const FOLDER_ICON_LABELS: Record<FolderIconId, string> = {
  folder: "Folder",
  briefcase: "Work",
  users: "People",
  "credit-card": "Banking",
  "shopping-bag": "Shopping",
  "graduation-cap": "Education",
  "gamepad-2": "Gaming",
  heart: "Personal",
  globe: "Web",
  key: "Keys",
  star: "Favorites",
  home: "Home",
};
export const FOLDER_NAME_MAX = 60;
export const MAX_FOLDERS_PER_USER = 200;

export const KDF_LIMITS = {
  memoryKiB: { min: 32768, max: 131072, default: 65536 },
  iterations: { min: 2, max: 6, default: 3 },
  parallelism: { min: 1, max: 2, default: 1 },
} as const;

export const SESSION_COOKIE = "hearth_session";
export const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;
export const VAULT_AUTO_LOCK_MS = 15 * 60 * 1000;
export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
export const RECOVERY_TTL_MS = 24 * 60 * 60 * 1000;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const OLD_PASSWORD_DAYS = 180;

export const CLIPBOARD_CLEAR_MS = 45_000;
