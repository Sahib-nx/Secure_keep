import { OLD_PASSWORD_DAYS } from "@/lib/constants";

const COMMON_PASSWORDS = new Set([
  "123456", "123456789", "qwerty", "password", "12345678", "111111", "1234567890", "1234567",
  "qwerty123", "000000", "1q2w3e", "aa12345678", "abc123", "password1", "1234", "qwertyuiop",
  "123321", "iloveyou", "welcome", "admin", "letmein", "monkey", "dragon", "football",
  "master", "sunshine", "princess", "shadow", "superman", "michael", "trustno1", "passw0rd",
  "password123", "welcome1", "changeme", "secret", "login", "starwars", "whatever", "freedom",
]);

const COMMON_FRAGMENT_RE = /(password|passw0rd|qwerty|letmein|welcome|admin|iloveyou|monkey|dragon|abc123|123456|000000|111111|trustno)/i;

export type PasswordRating = {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Very weak" | "Weak" | "Fair" | "Strong" | "Excellent";
  entropy: number;
  warning: string | null;
};

export function estimatePasswordEntropy(password: string): number {
  if (!password) return 0;
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^A-Za-z0-9\s]/.test(password)) pool += 33;
  if (/[^\x00-\x7F]/.test(password)) pool += 50;
  if (pool === 0) return 0;

  let entropy = password.length * Math.log2(pool);
  const lower = password.toLowerCase();

  if (COMMON_PASSWORDS.has(lower) || COMMON_FRAGMENT_RE.test(lower)) entropy = Math.min(entropy, 16);
  if (/^(.)\1+$/.test(password)) entropy = Math.min(entropy, 6);
  if (/(.)\1{2,}/.test(password)) entropy = Math.max(0, entropy - 12);
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|wert|asdf|sdfg)/i.test(password)) {
    entropy = Math.max(0, entropy - 10);
  }
  if (password.length < 8) entropy = Math.min(entropy, 24);
  return Math.max(0, Math.round(entropy * 10) / 10);
}

export function ratePassword(password: string): PasswordRating {
  const entropy = estimatePasswordEntropy(password);
  let score: PasswordRating["score"];
  let label: PasswordRating["label"];
  if (entropy < 28) {
    score = 0;
    label = "Very weak";
  } else if (entropy < 42) {
    score = 1;
    label = "Weak";
  } else if (entropy < 60) {
    score = 2;
    label = "Fair";
  } else if (entropy < 80) {
    score = 3;
    label = "Strong";
  } else {
    score = 4;
    label = "Excellent";
  }

  let warning: string | null = null;
  if (password.length < 12) warning = "Use at least 12 characters.";
  else if (COMMON_PASSWORDS.has(password.toLowerCase()) || COMMON_FRAGMENT_RE.test(password)) {
    warning = "This contains a common password pattern.";
  } else if (/(.)\1{2,}/.test(password)) warning = "Avoid repeated characters.";
  else if (score <= 1) warning = "Increase length and mix character types.";

  return { score, label, entropy, warning };
}

export type AuditItem = {
  id: string;
  name: string;
  username: string;
  password: string;
  updatedAt: string | Date;
};

export type AuditFinding = {
  entryId: string;
  name: string;
  username: string;
  reason: string;
  score?: number;
};

export type ReuseGroup = {
  /** Stable opaque label; never contains the password. */
  label: string;
  items: Array<Pick<AuditFinding, "entryId" | "name" | "username">>;
};

export type Recommendation = {
  id: string;
  title: string;
  body: string;
  severity: "high" | "medium" | "low" | "good";
  href?: string;
};

export type SecurityAnalysis = {
  total: number;
  score: number;
  grade: "Excellent" | "Good" | "Needs attention" | "At risk";
  weak: AuditFinding[];
  reused: ReuseGroup[];
  old: AuditFinding[];
  reusedItemCount: number;
  recommendations: Recommendation[];
};

export function analyzeVault(items: AuditItem[], now: Date = new Date(), options?: { mfaEnabled?: boolean }): SecurityAnalysis {
  const weak: AuditFinding[] = [];
  const old: AuditFinding[] = [];
  const byPassword = new Map<string, Array<Pick<AuditFinding, "entryId" | "name" | "username">>>();
  const oldCutoff = now.getTime() - OLD_PASSWORD_DAYS * 24 * 60 * 60 * 1000;

  for (const item of items) {
    const rating = ratePassword(item.password);
    const base = { entryId: item.id, name: item.name || "Untitled", username: item.username || "No username" };
    if (rating.score <= 1) {
      weak.push({ ...base, reason: rating.warning ?? rating.label, score: rating.score });
    } else if (COMMON_FRAGMENT_RE.test(item.password)) {
      weak.push({ ...base, reason: "Contains a common password pattern.", score: rating.score });
    }
    // Only count non-empty passwords for reuse.
    if (item.password) {
      const group = byPassword.get(item.password) ?? [];
      group.push(base);
      byPassword.set(item.password, group);
    }
    const updated = new Date(item.updatedAt).getTime();
    if (Number.isFinite(updated) && updated < oldCutoff) {
      old.push({ ...base, reason: `Not updated in over ${OLD_PASSWORD_DAYS} days.` });
    }
  }

  let groupIndex = 0;
  const reused: ReuseGroup[] = [];
  let reusedItemCount = 0;
  for (const group of byPassword.values()) {
    if (group.length > 1) {
      groupIndex += 1;
      reused.push({ label: `Group ${groupIndex}`, items: group });
      reusedItemCount += group.length;
    }
  }

  let deductions = 0;
  deductions += Math.min(35, weak.length * 8);
  deductions += Math.min(25, reusedItemCount * 7);
  deductions += Math.min(15, old.length * 3);
  const score = items.length === 0 ? 100 : Math.max(0, Math.min(100, 100 - deductions));
  const grade: SecurityAnalysis["grade"] =
    score >= 90 ? "Excellent" : score >= 75 ? "Good" : score >= 55 ? "Needs attention" : "At risk";

  const recommendations: Recommendation[] = [];
  if (items.length === 0) {
    recommendations.push({
      id: "start",
      title: "Add your first credential",
      body: "Your security score will update as soon as your vault has items to review.",
      severity: "low",
      href: "/app/vault/new",
    });
  }
  if (weak.length > 0) {
    recommendations.push({
      id: "weak",
      title: `Replace ${weak.length} weak password${weak.length === 1 ? "" : "s"}`,
      body: "Use the generator to create a long, unique password for each account.",
      severity: "high",
      href: "/app/generator",
    });
  }
  if (reused.length > 0) {
    recommendations.push({
      id: "reused",
      title: `Break up ${reused.length} reused password group${reused.length === 1 ? "" : "s"}`,
      body: "One leaked password should never unlock two accounts. Give each item its own secret.",
      severity: "high",
    });
  }
  if (old.length > 0) {
    recommendations.push({
      id: "old",
      title: `Refresh ${old.length} older password${old.length === 1 ? "" : "s"}`,
      body: `These items have not changed in ${OLD_PASSWORD_DAYS} days. Start with email and banking accounts.`,
      severity: "medium",
    });
  }
  if (options?.mfaEnabled === false) {
    recommendations.push({
      id: "mfa",
      title: "Turn on two-factor authentication",
      body: "Add a time-based code on top of your password to protect your vault sign-in.",
      severity: "medium",
      href: "/app/settings#security",
    });
  }
  if (items.length > 0 && weak.length === 0 && reused.length === 0 && old.length === 0) {
    recommendations.push({
      id: "maintain",
      title: "Your vault is in great shape",
      body: "Keep using unique passwords and review shared items from time to time.",
      severity: "good",
    });
  }

  return { total: items.length, score, grade, weak, reused, old, reusedItemCount, recommendations };
}
