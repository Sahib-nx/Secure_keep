const TONES = [
  "bg-[#e2efe9] text-[#1f5a48] dark:bg-[#173a2f] dark:text-[#9de2c6]",
  "bg-[#f3e7da] text-[#8a5228] dark:bg-[#3b2a1d] dark:text-[#e9b98e]",
  "bg-[#e5e8f4] text-[#3d4b7e] dark:bg-[#222a45] dark:text-[#b5c2ef]",
  "bg-[#f1e4e8] text-[#7c3d52] dark:bg-[#3c222b] dark:text-[#eab0c3]",
  "bg-[#e9eddb] text-[#556432] dark:bg-[#2b3420] dark:text-[#c3d69a]",
  "bg-[#e3ecef] text-[#365d6d] dark:bg-[#1e323a] dark:text-[#a7d2e0]",
];

export function avatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return TONES[hash % TONES.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function monogram(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  return trimmed[0].toUpperCase();
}

export function hostnameFromUrl(value: string): string {
  if (!value.trim()) return "";
  try {
    const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
    return new URL(withProtocol).hostname.replace(/^www\./, "");
  } catch {
    return value.replace(/^https?:\/\//, "").split("/")[0];
  }
}

export function safeExternalUrl(value: string): string | null {
  if (!value.trim()) return null;
  try {
    const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
    const url = new URL(withProtocol);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function formatDate(value: string | Date, opts?: Intl.DateTimeFormatOptions): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, opts ?? { year: "numeric", month: "short", day: "numeric" });
}

export function formatDateTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function relativeTime(value: string | Date, now: Date = new Date()): string {
  const date = value instanceof Date ? value : new Date(value);
  const diff = date.getTime() - now.getTime();
  if (!Number.isFinite(diff)) return "—";
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const fmt = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (abs < minute) return "just now";
  if (abs < hour) return fmt.format(Math.round(diff / minute), "minute");
  if (abs < day) return fmt.format(Math.round(diff / hour), "hour");
  if (abs < 30 * day) return fmt.format(Math.round(diff / day), "day");
  return formatDate(date);
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export function parseTags(input: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of input.split(",")) {
    const tag = raw.trim().replace(/^#/, "").slice(0, 30);
    const key = tag.toLowerCase();
    if (tag && !seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
    if (tags.length >= 12) break;
  }
  return tags;
}

export function hostOfEmail(email: string): string {
  const at = email.lastIndexOf("@");
  return at >= 0 ? email.slice(at + 1) : "";
}

export function truncate(value: string, max = 120): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}
