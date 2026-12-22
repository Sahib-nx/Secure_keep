"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  FileText,
  KeyRound,
  Laptop,
  LogIn,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { PasskeysCard } from "@/components/passkeys-card";
import { useVault } from "@/components/vault-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api";
import { formatDateTime, relativeTime } from "@/lib/format";
import { analyzeVault, type AuditFinding, type Recommendation } from "@/lib/password/strength";
import type { SecurityEventInfo, SessionInfo } from "@/lib/types";
import { cn } from "@/lib/utils";

function eventStyle(type: string): { icon: React.ComponentType<{ className?: string }>; tone: string } {
  if (type === "auth.login_failed" || type.includes("failed"))
    return { icon: ShieldAlert, tone: "bg-destructive/10 text-destructive" };
  if (type === "auth.login") return { icon: LogIn, tone: "bg-success-soft text-success" };
  if (type === "auth.logout") return { icon: LogOut, tone: "bg-muted text-muted-foreground" };
  if (type.startsWith("sharing.")) return { icon: Share2, tone: "bg-accent-soft text-accent" };
  if (type.startsWith("family.")) return { icon: UsersRound, tone: "bg-primary/10 text-primary" };
  if (type.startsWith("session.")) return { icon: MonitorSmartphone, tone: "bg-muted text-foreground" };
  if (type.startsWith("account.mfa")) return { icon: ShieldCheck, tone: "bg-primary/10 text-primary" };
  if (type.startsWith("account.")) return { icon: KeyRound, tone: "bg-warning-soft text-warning" };
  if (type.startsWith("vault.") || type.startsWith("notes.")) return { icon: FileText, tone: "bg-muted text-foreground" };
  return { icon: Activity, tone: "bg-muted text-muted-foreground" };
}

function severityStyle(severity: Recommendation["severity"]): string {
  switch (severity) {
    case "high":
      return "bg-destructive";
    case "medium":
      return "bg-warning";
    case "low":
      return "bg-muted-foreground";
    default:
      return "bg-success";
  }
}

function IssueRow({ item, reason }: { item: AuditFinding; reason?: string }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="truncate text-[13.5px] font-medium text-foreground">{item.name}</p>
        <p className="truncate text-[12px] text-muted-foreground">{item.username}</p>
        {reason && <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{reason}</p>}
      </div>
      <Link
        href={`/app/vault/${item.entryId}`}
        className="shrink-0 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-primary transition-colors hover:bg-primary/10"
      >
        Update
      </Link>
    </li>
  );
}

export default function SecurityPage() {
  const { entries, loading, family } = useVault();
  const { user, lock } = useAuth();
  const [events, setEvents] = React.useState<SecurityEventInfo[]>([]);
  const [sessions, setSessions] = React.useState<SessionInfo[]>([]);
  const [activityLoading, setActivityLoading] = React.useState(true);
  const [activityError, setActivityError] = React.useState<string | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [lastScan, setLastScan] = React.useState<Date | null>(null);

  const loadActivity = React.useCallback(async () => {
    try {
      const [eventRes, sessionRes] = await Promise.all([
        apiFetch<{ events: SecurityEventInfo[] }>("/api/security/events?limit=20"),
        apiFetch<{ sessions: SessionInfo[] }>("/api/sessions"),
      ]);
      setEvents(eventRes.events);
      setSessions(sessionRes.sessions);
      setActivityError(null);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        lock();
        return;
      }
      setActivityError(getErrorMessage(err, "Could not load account activity."));
    } finally {
      setActivityLoading(false);
    }
  }, [lock]);

  React.useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  const analysis = React.useMemo(
    () =>
      analyzeVault(
        entries.map((e) => ({
          id: e.id,
          name: e.name,
          username: e.username,
          password: e.password,
          updatedAt: e.updatedAt,
        })),
        new Date(),
        { mfaEnabled: user?.mfaEnabled },
      ),
    [entries, user?.mfaEnabled],
  );

  const hasItems = analysis.total > 0;
  const hasFindings = analysis.weak.length + analysis.reused.length + analysis.old.length > 0;
  const activeCount = sessions.length;
  const otherSessions = sessions.filter((s) => !s.current).length;

  const runScan = async () => {
    setScanning(true);
    await loadActivity();
    setLastScan(new Date());
    setScanning(false);
    toast.success("Local scan complete", {
      icon: <CheckCircle2 className="h-4 w-4 text-success" />,
      description: hasItems
        ? `${analysis.total} credential${analysis.total === 1 ? "" : "s"} checked on this device.`
        : "Add a credential to run a password review.",
    });
  };

  const ringColor = !hasItems
    ? "var(--muted-foreground)"
    : analysis.score >= 90
      ? "var(--success)"
      : analysis.score >= 75
        ? "var(--primary)"
        : analysis.score >= 55
          ? "var(--warning)"
          : "var(--destructive)";
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - (hasItems ? analysis.score : 0) / 100);

  if (loading) {
    return (
      <div>
        <div className="mb-6">
          <Skeleton className="mb-2 h-8 w-56" />
          <Skeleton className="h-5 w-80 max-w-full" />
        </div>
        <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
          <Skeleton className="h-[280px] rounded-xl" />
          <Skeleton className="h-[280px] rounded-xl" />
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-[300px] rounded-xl" />
          <Skeleton className="h-[300px] rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">Security Center</p>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] sm:text-[30px]">Vault security</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            Password checks run on this device after decryption. Plaintext passwords never leave your browser.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => void runScan()} disabled={scanning}>
            <RefreshCw className={cn(scanning && "animate-spin")} /> {scanning ? "Scanning…" : "Run local scan"}
          </Button>
        </div>
      </div>

      <PasskeysCard />

      {/* Score + recommendations */}
      <div className="grid items-stretch gap-5 lg:grid-cols-[0.82fr_1.18fr]">
        <Card className="relative overflow-hidden">
          <CardContent className="flex h-full flex-col pt-5 sm:pt-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Vault health</p>
                <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.015em]">
                  {!hasItems ? "Ready when you are" : analysis.grade}
                </h2>
              </div>
              <Badge variant={!hasItems ? "secondary" : analysis.score >= 90 ? "success" : analysis.score >= 75 ? "default" : analysis.score >= 55 ? "warning" : "danger"}>
                {!hasItems ? "No items yet" : `${analysis.total} item${analysis.total === 1 ? "" : "s"}`}
              </Badge>
            </div>

            <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-center">
              <div className="relative h-[132px] w-[132px] shrink-0">
                <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90" aria-hidden="true">
                  <circle cx="55" cy="55" r={radius} fill="none" stroke="var(--muted)" strokeWidth="9" />
                  <circle
                    cx="55"
                    cy="55"
                    r={radius}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    className="transition-[stroke-dashoffset] duration-700 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-serif text-[40px] leading-none tracking-[-0.03em] text-foreground">
                    {hasItems ? analysis.score : "—"}
                  </span>
                  <span className="mt-1 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
                    {hasItems ? "out of 100" : "score"}
                  </span>
                </div>
              </div>
              <div className="w-full flex-1 space-y-2.5">
                {[
                  { label: "Weak passwords", value: analysis.weak.length, dot: "bg-destructive" },
                  { label: "Reused passwords", value: analysis.reusedItemCount, dot: "bg-warning" },
                  { label: "Older than 180 days", value: analysis.old.length, dot: "bg-accent" },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
                      <span className={cn("h-2 w-2 rounded-full", row.dot)} /> {row.label}
                    </span>
                    <span className="text-[14px] font-semibold tabular-nums text-foreground">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>

            <p className="mt-4 text-[12px] leading-relaxed text-muted-foreground">
              {lastScan
                ? `Last scan ran ${relativeTime(lastScan).replace(" ago", "")} ago on this device.`
                : "The score updates as you add, edit, or remove credentials."}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recommendations</CardTitle>
            <CardDescription>Practical next steps, ordered by impact on your vault.</CardDescription>
          </CardHeader>
          <CardContent className="pt-3">
            <ul className="space-y-2.5">
              {analysis.recommendations.map((rec) => (
                <li key={rec.id} className="flex items-start gap-3 rounded-xl border border-border bg-background/40 px-3.5 py-3">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", severityStyle(rec.severity))} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-foreground">{rec.title}</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{rec.body}</p>
                  </div>
                  {rec.href && (
                    <Link
                      href={rec.href}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] font-medium text-primary transition-colors hover:bg-primary/10"
                    >
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Findings */}
      <div className="mt-5">
        {!hasItems ? (
          <Card className="bg-card/60">
            <CardContent className="flex flex-col items-center py-8 text-center sm:py-10">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h2 className="mt-3.5 text-base font-semibold tracking-[-0.01em]">Nothing to review yet</h2>
              <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
                Add credentials to your vault. Secure Keep will check for weak, reused, and aging passwords without sending
                them anywhere.
              </p>
              <Button asChild className="mt-5">
                <Link href="/app/vault/new">Add a credential</Link>
              </Button>
            </CardContent>
          </Card>
        ) : !hasFindings ? (
          <Card className="border-success/25 bg-success-soft/40">
            <CardContent className="flex items-start gap-3.5 py-5 sm:py-6">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">No password issues found</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  None of your {analysis.total} credential{analysis.total === 1 ? " is" : "s are"} weak, reused, or older
                  than 180 days. Keep using the generator for new accounts.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-5 lg:grid-cols-3">
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="text-[15px]">Weak passwords</CardTitle>
                <Badge variant={analysis.weak.length > 0 ? "danger" : "secondary"}>{analysis.weak.length}</Badge>
              </CardHeader>
              <CardContent className="pt-3">
                {analysis.weak.length === 0 ? (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">None found. Every password has a reasonable length and mix.</p>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {analysis.weak.map((item) => (
                      <IssueRow key={item.entryId} item={item} reason={item.reason} />
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="text-[15px]">Reused passwords</CardTitle>
                <Badge variant={analysis.reused.length > 0 ? "warning" : "secondary"}>{analysis.reused.length} group{analysis.reused.length === 1 ? "" : "s"}</Badge>
              </CardHeader>
              <CardContent className="pt-3">
                {analysis.reused.length === 0 ? (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">No two credentials share a password. Each leak stays contained.</p>
                ) : (
                  <div className="space-y-3">
                    {analysis.reused.map((group) => (
                      <div key={group.label} className="rounded-xl border border-border bg-background/40 px-3 py-2.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                          {group.label} · {group.items.length} items
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {group.items.map((item) => (
                            <li key={item.entryId} className="flex items-center justify-between gap-2">
                              <span className="min-w-0">
                                <span className="block truncate text-[13px] font-medium text-foreground">{item.name}</span>
                                <span className="block truncate text-[11.5px] text-muted-foreground">{item.username}</span>
                              </span>
                              <Link href={`/app/vault/${item.entryId}`} className="shrink-0 rounded-lg px-2 py-1 text-[12px] font-medium text-primary hover:bg-primary/10">
                                Update
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="text-[15px]">Older passwords</CardTitle>
                <Badge variant={analysis.old.length > 0 ? "accent" : "secondary"}>{analysis.old.length}</Badge>
              </CardHeader>
              <CardContent className="pt-3">
                {analysis.old.length === 0 ? (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">All passwords were updated within the last 180 days.</p>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {analysis.old.map((item) => (
                      <IssueRow key={item.entryId} item={item} reason={item.reason} />
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Activity and sessions */}
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent account activity</CardTitle>
              <CardDescription className="mt-1">Security events for sign-ins, sharing, keys, and family changes.</CardDescription>
            </div>
            <Activity className="h-4 w-4 shrink-0 text-muted-foreground" />
          </CardHeader>
          <CardContent className="pt-3">
            {activityLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-11 w-full" />
                ))}
              </div>
            ) : activityError ? (
              <div className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">
                {activityError}{" "}
                <button type="button" className="font-medium text-primary underline" onClick={() => void loadActivity()}>
                  Try again
                </button>
              </div>
            ) : events.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-muted-foreground">No account activity yet.</p>
            ) : (
              <ul className="divide-y divide-border/70">
                {events.slice(0, 8).map((event) => {
                  const style = eventStyle(event.type);
                  const Icon = style.icon;
                  return (
                    <li key={event.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", style.tone)}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] leading-snug text-foreground">{event.message}</p>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground" title={formatDateTime(event.createdAt)}>
                          {relativeTime(event.createdAt)} · {formatDateTime(event.createdAt)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Active sessions</CardTitle>
                <CardDescription className="mt-1">
                  {activityLoading
                    ? "Loading devices…"
                    : `${activeCount} active session${activeCount === 1 ? "" : "s"}${otherSessions > 0 ? ` · ${otherSessions} other device${otherSessions === 1 ? "" : "s"}` : " · only this device"}`}
                </CardDescription>
              </div>
              <MonitorSmartphone className="h-4 w-4 shrink-0 text-muted-foreground" />
            </CardHeader>
            <CardContent className="pt-3">
              {activityLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : (
                <>
                  <ul className="space-y-2">
                    {sessions.slice(0, 3).map((session) => {
                      const mobile = /iPhone|Android|iPad/i.test(session.userAgent);
                      const DeviceIcon = mobile ? Smartphone : Laptop;
                      return (
                        <li key={session.id} className="flex items-center gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            <DeviceIcon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-medium text-foreground">{session.deviceName}</p>
                            <p className="text-[11.5px] text-muted-foreground">Active {relativeTime(session.lastSeenAt)}</p>
                          </div>
                          {session.current && <Badge variant="success" className="px-2 py-0 text-[10.5px]">This device</Badge>}
                        </li>
                      );
                    })}
                  </ul>
                  <Button asChild variant="outline" className="mt-3.5 w-full">
                    <Link href="/app/sessions">
                      Manage sessions <ArrowRight />
                    </Link>
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="bg-card/60">
            <CardContent className="flex items-start gap-3 pt-5 sm:pt-6">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                {family?.family
                  ? "Sharing is limited to your family group. Revoking a share rotates that item's key so future reads fail for the removed person."
                  : "No family group yet. Without one, nobody else can receive shares from you."}{" "}
                A compromised browser or extension can still read what you can read while the vault is unlocked.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
