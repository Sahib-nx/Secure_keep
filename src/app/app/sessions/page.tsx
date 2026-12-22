"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Laptop, Loader2, LogOut, MonitorSmartphone, RefreshCw, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api";
import { formatDateTime, relativeTime, truncate } from "@/lib/format";
import type { SessionInfo } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function SessionsPage() {
  const router = useRouter();
  const { lock, logout } = useAuth();
  const [sessions, setSessions] = React.useState<SessionInfo[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [confirmOthers, setConfirmOthers] = React.useState(false);
  const [revokingOthers, setRevokingOthers] = React.useState(false);
  const [otherError, setOtherError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      const res = await apiFetch<{ sessions: SessionInfo[] }>("/api/sessions");
      setSessions(res.sessions);
      setError(null);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        lock();
        return;
      }
      setError(getErrorMessage(err, "Could not load your sessions."));
    } finally {
      setLoading(false);
    }
  }, [lock]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const revoke = async (session: SessionInfo) => {
    if (session.current) {
      await logout();
      toast.success("Signed out");
      router.replace("/login");
      return;
    }
    setBusyId(session.id);
    try {
      await apiFetch(`/api/sessions/${session.id}`, { method: "DELETE" });
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      toast.success("Session signed out", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: `${session.deviceName} must sign in again.`,
      });
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not sign out that session."));
    } finally {
      setBusyId(null);
    }
  };

  const revokeOthers = async () => {
    setRevokingOthers(true);
    setOtherError(null);
    try {
      const res = await apiFetch<{ ok: boolean; revokedCount: number }>("/api/sessions/revoke-others", { method: "POST" });
      setConfirmOthers(false);
      await load();
      toast.success("Other devices signed out", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: `${res.revokedCount} session${res.revokedCount === 1 ? "" : "s"} ended. This device stays signed in.`,
      });
    } catch (err) {
      setOtherError(getErrorMessage(err, "Could not sign out the other sessions."));
    } finally {
      setRevokingOthers(false);
    }
  };

  const others = sessions.filter((s) => !s.current).length;

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Session Management"
        description="See where your account is signed in. Revoke any session you do not recognize."
        actions={
          <>
            <Button variant="outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={cn(loading && "animate-spin")} /> Refresh
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setOtherError(null);
                setConfirmOthers(true);
              }}
              disabled={loading || others === 0}
            >
              <LogOut /> Sign out other devices
            </Button>
          </>
        }
      />

      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-foreground">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-[148px] rounded-xl" />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={<MonitorSmartphone />}
          title="No active sessions"
          description="Sign in again to start a new session."
        />
      ) : (
        <div className="space-y-3">
          {sessions.map((session) => {
            const mobile = /iPhone|Android|iPad/i.test(session.userAgent);
            const DeviceIcon = mobile ? Smartphone : Laptop;
            return (
              <Card key={session.id} className={cn(session.current && "border-primary/30")}>
                <CardContent className="flex flex-col gap-4 pt-5 sm:flex-row sm:items-start sm:justify-between sm:pt-5">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                      <DeviceIcon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">{session.deviceName}</h2>
                        {session.current && <Badge variant="success" className="px-2 py-0 text-[10.5px]">This device</Badge>}
                      </div>
                      <p className="mt-1 max-w-xl break-words text-[12.5px] leading-relaxed text-muted-foreground">
                        {truncate(session.userAgent, 160)}
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 text-[12.5px] sm:grid-cols-3">
                        <div>
                          <p className="text-muted-foreground">Last active</p>
                          <p className="mt-0.5 font-medium text-foreground" title={formatDateTime(session.lastSeenAt)}>{relativeTime(session.lastSeenAt)}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Signed in</p>
                          <p className="mt-0.5 font-medium text-foreground">{formatDateTime(session.createdAt)}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Session ends</p>
                          <p className="mt-0.5 font-medium text-foreground">{formatDateTime(session.expiresAt)}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <Button
                    variant={session.current ? "outline" : "destructive-outline"}
                    size="sm"
                    className="self-start"
                    onClick={() => void revoke(session)}
                    disabled={busyId === session.id}
                  >
                    {busyId === session.id ? (
                      <Loader2 className="animate-spin" />
                    ) : session.current ? (
                      <LogOut />
                    ) : (
                      <Trash2 />
                    )}
                    {session.current ? "Sign out" : "Revoke"}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="mt-5 bg-card/60">
        <CardHeader>
          <CardTitle className="text-[15px]">How sessions protect you</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 pt-1 text-[13px] leading-relaxed text-muted-foreground sm:grid-cols-3">
          <p><span className="font-medium text-foreground">2-hour idle limit.</span> An inactive session ends on its own.</p>
          <p><span className="font-medium text-foreground">7-day maximum.</span> After that, every device must sign in again.</p>
          <p><span className="font-medium text-foreground">Vault locks separately.</span> After 15 minutes idle or a page reload, your password is needed again.</p>
        </CardContent>
      </Card>

      <Dialog open={confirmOthers} onOpenChange={(open) => !open && !revokingOthers && setConfirmOthers(false)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <LogOut className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Sign out other devices?</DialogTitle>
            <DialogDescription>
              {others} other session{others === 1 ? "" : "s"} will end immediately. This device stays signed in. Anyone
              using those sessions will need your password to sign in again.
            </DialogDescription>
          </DialogHeader>
          {otherError && (
            <div className="px-5 sm:px-6">
              <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">{otherError}</div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOthers(false)} disabled={revokingOthers}>Cancel</Button>
            <Button variant="destructive" onClick={() => void revokeOthers()} disabled={revokingOthers}>
              {revokingOthers ? (<><Loader2 className="animate-spin" /> Signing out…</>) : (<><LogOut /> Sign out other devices</>)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
