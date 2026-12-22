"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  FileText,
  Fingerprint,
  KeyRound,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  UsersRound,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { useVault } from "@/components/vault-provider";
import { CredentialDetailDialog } from "@/components/vault/credential-detail-dialog";
import { ShareDialog } from "@/components/vault/share-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCopy } from "@/hooks/use-copy";
import { apiFetch } from "@/lib/api";
import { avatarTone, greeting, hostnameFromUrl, initials, monogram, relativeTime } from "@/lib/format";
import { analyzeVault } from "@/lib/password/strength";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { entries, notes, sharedWithMe, sharedByMe, family, loading } = useVault();
  const { copy } = useCopy();
  const [greetingText, setGreetingText] = React.useState("Welcome back");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [shareId, setShareId] = React.useState<string | null>(null);
  const [passkeyCount, setPasskeyCount] = React.useState<number | null>(null);

  React.useEffect(() => {
    setGreetingText(greeting(new Date()));
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    apiFetch<{ passkeys: { id: string }[] }>("/api/passkeys")
      .then((res) => {
        if (!cancelled) setPasskeyCount(res.passkeys.length);
      })
      .catch(() => {
        // The prompt is optional. Do not block the dashboard on it.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const analysis = React.useMemo(
    () =>
      analyzeVault(
        entries.map((e) => ({ id: e.id, name: e.name, username: e.username, password: e.password, updatedAt: e.updatedAt })),
        new Date(),
        { mfaEnabled: user?.mfaEnabled },
      ),
    [entries, user?.mfaEnabled],
  );

  const recent = React.useMemo(
    () => [...entries].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 4),
    [entries],
  );
  const recentNotes = React.useMemo(
    () => [...notes].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 2),
    [notes],
  );

  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "";
  const hasItems = analysis.total > 0;
  const issueCount = analysis.weak.length + analysis.reused.length + analysis.old.length;
  const sharedCount = sharedByMe.reduce((sum, s) => sum + s.shares.length, 0);
  const ownerName = family?.family ? family.members.find((m) => m.role === "owner")?.name ?? "Owner" : "";

  const ringColor = !hasItems
    ? "var(--muted-foreground)"
    : analysis.score >= 90
      ? "var(--success)"
      : analysis.score >= 75
        ? "var(--primary)"
        : analysis.score >= 55
          ? "var(--warning)"
          : "var(--destructive)";
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - (hasItems ? analysis.score : 0) / 100);

  const selected = entries.find((e) => e.id === selectedId) ?? null;
  const shareEntry = entries.find((e) => e.id === shareId) ?? null;

  const quickActions = [
    { href: "/app/vault/new", label: "Add credential", hint: "Encrypt a new login", icon: Plus, tone: "bg-primary/10 text-primary" },
    { href: "/app/generator", label: "Generate password", hint: "Strong and random", icon: Sparkles, tone: "bg-accent-soft text-accent" },
    { href: "/app/notes", label: "New secure note", hint: "Recovery codes, docs", icon: FileText, tone: "bg-success-soft text-success" },
    family?.family
      ? { href: "/app/shared-by-me", label: "Manage sharing", hint: `${sharedCount} active share${sharedCount === 1 ? "" : "s"}`, icon: Users, tone: "bg-muted text-foreground" }
      : { href: "/app/family", label: "Create a family", hint: "Invite your people", icon: UsersRound, tone: "bg-muted text-foreground" },
  ];

  if (loading) {
    return (
      <div>
        <Skeleton className="mb-2 h-4 w-24" />
        <Skeleton className="mb-2 h-10 w-72 max-w-full" />
        <Skeleton className="mb-6 h-5 w-96 max-w-full" />
        <div className="grid gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-[230px] rounded-xl" />
          ))}
        </div>
        <div className="mt-5 grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
          <Skeleton className="h-[320px] rounded-xl" />
          <Skeleton className="h-[320px] rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">Dashboard</p>
          <h1 className="font-serif text-[32px] font-normal leading-[1.08] tracking-[-0.025em] text-foreground sm:text-[40px]">
            {greetingText}{firstName ? `, ${firstName}` : ""}.
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            {entries.length === 0
              ? "Your private vault is ready. Add your first login and it will appear here, encrypted."
              : `${entries.length} credential${entries.length === 1 ? "" : "s"} protected. ${issueCount === 0 ? "No password issues need attention right now." : `${issueCount} security item${issueCount === 1 ? "" : "s"} could use a look.`}`}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button asChild>
            <Link href="/app/vault/new">
              <Plus /> Add credential
            </Link>
          </Button>
        </div>
      </div>

      {passkeyCount === 0 && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-primary/20 bg-primary/[0.04] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Fingerprint className="h-[19px] w-[19px]" />
            </span>
            <div>
              <p className="text-[14px] font-semibold text-foreground">Add a passkey for faster sign-in</p>
              <p className="mt-0.5 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">
                Use your fingerprint, face recognition, or screen lock to sign in. Your device chooses the method.
              </p>
            </div>
          </div>
          <Button asChild variant="outline" className="shrink-0">
            <Link href="/app/security">
              Set up a passkey <ArrowRight />
            </Link>
          </Button>
        </div>
      )}

      {/* Overview cards */}
      <div className="grid items-stretch gap-4 lg:grid-cols-3">
        {/* Security overview */}
        <Card className="flex flex-col">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-1">
            <CardTitle className="text-[15px]">Vault health</CardTitle>
            <Badge variant={!hasItems ? "secondary" : analysis.score >= 90 ? "success" : analysis.score >= 75 ? "default" : analysis.score >= 55 ? "warning" : "danger"}>
              {!hasItems ? "No items yet" : analysis.grade}
            </Badge>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col pt-2">
            <div className="flex items-center gap-4">
              <div className="relative h-[108px] w-[108px] shrink-0">
                <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
                  <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--muted)" strokeWidth="8" />
                  <circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    className="transition-[stroke-dashoffset] duration-700 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-serif text-[32px] leading-none tracking-[-0.03em] text-foreground">
                    {hasItems ? analysis.score : "—"}
                  </span>
                  <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">score</span>
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="text-muted-foreground">Weak</span>
                  <span className={cn("font-semibold tabular-nums", analysis.weak.length > 0 ? "text-destructive" : "text-foreground")}>{analysis.weak.length}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="text-muted-foreground">Reused</span>
                  <span className={cn("font-semibold tabular-nums", analysis.reused.length > 0 ? "text-warning" : "text-foreground")}>{analysis.reusedItemCount}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="text-muted-foreground">Older than 180d</span>
                  <span className={cn("font-semibold tabular-nums", analysis.old.length > 0 ? "text-accent" : "text-foreground")}>{analysis.old.length}</span>
                </div>
              </div>
            </div>
            <div className="mt-auto pt-4">
              <Button asChild variant="outline" className="w-full">
                <Link href="/app/security">
                  Open Security Center <ArrowRight />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Quick actions */}
        <Card className="flex flex-col">
          <CardHeader className="pb-1">
            <CardTitle className="text-[15px]">Quick actions</CardTitle>
            <CardDescription>Common tasks, one tap away.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col pt-3">
            <div className="grid flex-1 grid-cols-2 gap-2.5">
              {quickActions.map((action) => (
                <Link
                  key={action.href + action.label}
                  href={action.href}
                  className="group flex flex-col justify-between rounded-xl border border-border bg-background/40 p-3.5 transition-[border-color,background-color] hover:border-primary/30 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg [&_svg]:h-[17px] [&_svg]:w-[17px]", action.tone)}>
                    <action.icon />
                  </span>
                  <span className="mt-3">
                    <span className="block text-[13.5px] font-semibold leading-snug text-foreground">{action.label}</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-muted-foreground">{action.hint}</span>
                  </span>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Family */}
        <Card className="flex flex-col">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-1">
            <CardTitle className="text-[15px]">Family</CardTitle>
            {family?.family && <Badge variant="secondary">{family.members.length} member{family.members.length === 1 ? "" : "s"}</Badge>}
          </CardHeader>
          <CardContent className="flex flex-1 flex-col pt-2">
            {family?.family ? (
              <>
                <p className="font-serif text-[24px] leading-tight tracking-[-0.02em] text-foreground">{family.family.name}</p>
                <p className="mt-1 text-[12.5px] text-muted-foreground">Owner: {ownerName}</p>
                <div className="mt-4 flex items-center">
                  {family.members.slice(0, 5).map((member, index) => (
                    <span
                      key={member.userId}
                      className={cn(
                        "flex h-9 w-9 items-center justify-center rounded-full border-2 border-card text-[11.5px] font-semibold",
                        avatarTone(member.email),
                        index > 0 && "-ml-2",
                      )}
                      title={member.name}
                    >
                      {initials(member.name)}
                    </span>
                  ))}
                  {family.members.length > 5 && (
                    <span className="-ml-2 flex h-9 w-9 items-center justify-center rounded-full border-2 border-card bg-muted text-[11px] font-medium text-muted-foreground">
                      +{family.members.length - 5}
                    </span>
                  )}
                </div>
                <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                  {sharedCount > 0
                    ? `You are sharing ${sharedByMe.length} item${sharedByMe.length === 1 ? "" : "s"} with ${sharedCount} recipient${sharedCount === 1 ? "" : "s"}.`
                    : sharedWithMe.length > 0
                      ? `${sharedWithMe.length} item${sharedWithMe.length === 1 ? " has" : "s have"} been shared with you.`
                      : "Nothing is shared yet. Sharing is always explicit."}
                </p>
                <div className="mt-auto flex gap-2 pt-4">
                  <Button asChild variant="outline" className="flex-1">
                    <Link href="/app/shared-by-me">Shared by me</Link>
                  </Button>
                  <Button asChild variant="ghost" size="icon" aria-label="Family members" title="Family members">
                    <Link href="/app/family"><UsersRound /></Link>
                  </Button>
                </div>
              </>
            ) : (
              <>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <UsersRound className="h-[19px] w-[19px]" />
                </span>
                <p className="mt-3.5 text-[15px] font-semibold tracking-[-0.01em] text-foreground">No family group yet</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                  Create a group to invite family members and share selected logins. Everyone keeps a private vault.
                </p>
                <div className="mt-auto pt-4">
                  <Button asChild variant="outline" className="w-full">
                    <Link href="/app/family">
                      Create a family group <ArrowRight />
                    </Link>
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent and side column */}
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1.4fr_0.6fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent credentials</CardTitle>
              <CardDescription className="mt-1">Your most recently updated logins.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/app/vault">
                View all <ArrowRight />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="pt-3">
            {recent.length === 0 ? (
              <div className="flex flex-col items-center rounded-xl border border-dashed border-border px-5 py-10 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <KeyRound className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-semibold text-foreground">No credentials yet</p>
                <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-muted-foreground">
                  Add your first login. It is encrypted on this device before it is saved.
                </p>
                <Button asChild className="mt-4">
                  <Link href="/app/vault/new"><Plus /> Add your first credential</Link>
                </Button>
              </div>
            ) : (
              <ul className="divide-y divide-border/70">
                {recent.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setSelectedId(entry.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`View ${entry.name}`}
                    >
                      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[14px] font-semibold", avatarTone(entry.name + entry.id))}>
                        {monogram(entry.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold text-foreground">{entry.name}</span>
                        <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                          {entry.username || hostnameFromUrl(entry.url) || "No username"}
                        </span>
                      </span>
                    </button>
                    <span className="hidden shrink-0 text-[12px] text-muted-foreground sm:block">{relativeTime(entry.updatedAt)}</span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => void copy(entry.username, "Username copied")}
                        disabled={!entry.username}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                        aria-label={`Copy username for ${entry.name}`}
                        title="Copy username"
                      >
                        <UserRound className="h-[17px] w-[17px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void copy(entry.password, "Password copied", { sensitive: true })}
                        disabled={!entry.password}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                        aria-label={`Copy password for ${entry.name}`}
                        title="Copy password"
                      >
                        <Copy className="h-[16px] w-[16px]" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-[15px]">Shared with you</CardTitle>
                <CardDescription className="mt-1">From your family members.</CardDescription>
              </div>
              <Badge variant="secondary">{sharedWithMe.length}</Badge>
            </CardHeader>
            <CardContent className="pt-3">
              {sharedWithMe.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border px-4 py-5 text-center">
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    Nothing shared with you yet. Items family members share will appear here.
                  </p>
                  <Button asChild variant="ghost" size="sm" className="mt-2">
                    <Link href="/app/shared-with-me">Open Shared With Me</Link>
                  </Button>
                </div>
              ) : (
                <>
                  <ul className="space-y-2">
                    {sharedWithMe.slice(0, 3).map((item) => (
                      <li key={item.shareId}>
                        <Link
                          href="/app/shared-with-me"
                          className="flex items-center gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5 transition-colors hover:bg-muted/50"
                        >
                          <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[13px] font-semibold", avatarTone(item.name + item.entryId))}>
                            {monogram(item.name)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold text-foreground">{item.name}</span>
                            <span className="block truncate text-[11.5px] text-muted-foreground">From {item.ownerName}</span>
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Button asChild variant="outline" className="mt-3.5 w-full">
                    <Link href="/app/shared-with-me">View all shared with you</Link>
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-[15px]">Secure notes</CardTitle>
                <CardDescription className="mt-1">Encrypted reminders and codes.</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/app/notes">Open</Link>
              </Button>
            </CardHeader>
            <CardContent className="pt-3">
              {recentNotes.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-4 py-4 text-center text-[13px] leading-relaxed text-muted-foreground">
                  No notes yet. Keep recovery codes and private details encrypted here.
                </p>
              ) : (
                <ul className="space-y-2">
                  {recentNotes.map((note) => (
                    <li key={note.id}>
                      <Link href="/app/notes" className="flex items-center gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5 transition-colors hover:bg-muted/50">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                          <FileText className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-foreground">{note.title}</span>
                          <span className="block truncate text-[11.5px] text-muted-foreground">{note.category} · {relativeTime(note.updatedAt)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-muted/60 px-3.5 py-3 text-[12px] leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  {user?.mfaEnabled
                    ? "Two-factor authentication is on. Your sign-in has an extra layer."
                    : "Two-factor authentication is off. Turn it on in Account settings for an extra sign-in layer."}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <CredentialDetailDialog
        entry={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelectedId(null)}
        onEdit={(entry) => {
          setSelectedId(null);
          router.push(`/app/vault/${entry.id}`);
        }}
        onShare={(entry) => {
          setSelectedId(null);
          setShareId(entry.id);
        }}
      />
      <ShareDialog entry={shareEntry} open={Boolean(shareId && shareEntry)} onOpenChange={(open) => !open && setShareId(null)} />
      <span className="sr-only" aria-live="polite">
        {hasItems ? <CheckCircle2 /> : null}
      </span>
    </div>
  );
}
