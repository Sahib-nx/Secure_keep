"use client";

import * as React from "react";
import { CheckCircle2, Copy, Link2, Loader2, LogOut, ShieldCheck, Trash2, UserMinus, UserPlus, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { useVault } from "@/components/vault-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useCopy } from "@/hooks/use-copy";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { avatarTone, formatDate, initials, relativeTime } from "@/lib/format";
import type { FamilyMemberInfo } from "@/lib/types";
import { cn } from "@/lib/utils";

function tokenFromInput(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  try {
    if (raw.includes("token=")) {
      const url = new URL(raw, window.location.origin);
      return url.searchParams.get("token") ?? raw;
    }
  } catch {
    // Treat it as a raw token.
  }
  return raw;
}

export default function FamilyPage() {
  const { user } = useAuth();
  const { family, loading, refreshFamily, refreshAll } = useVault();
  const { copy } = useCopy();

  const [familyName, setFamilyName] = React.useState("");
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [joinInput, setJoinInput] = React.useState("");
  const [joinError, setJoinError] = React.useState<string | null>(null);
  const [joining, setJoining] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteBusy, setInviteBusy] = React.useState(false);
  const [inviteError, setInviteError] = React.useState<string | null>(null);
  const [latestInvite, setLatestInvite] = React.useState<{ url: string; email: string } | null>(null);
  const [removeTarget, setRemoveTarget] = React.useState<FamilyMemberInfo | null>(null);
  const [removing, setRemoving] = React.useState(false);
  const [removeError, setRemoveError] = React.useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const [leaveError, setLeaveError] = React.useState<string | null>(null);
  const [revokeBusyId, setRevokeBusyId] = React.useState<string | null>(null);

  const onCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateError(null);
    if (!familyName.trim()) {
      setCreateError("Enter a family name.");
      return;
    }
    setCreating(true);
    try {
      await apiFetch("/api/family", { method: "POST", body: { name: familyName.trim() } });
      setFamilyName("");
      await refreshAll(true);
      toast.success("Family group created", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: "Invite a family member next. Sharing stays opt-in.",
      });
    } catch (err) {
      setCreateError(getErrorMessage(err, "Could not create the family group."));
    } finally {
      setCreating(false);
    }
  };

  const onJoin = async (event: React.FormEvent) => {
    event.preventDefault();
    setJoinError(null);
    const token = tokenFromInput(joinInput);
    if (!token) {
      setJoinError("Paste an invite link or code.");
      return;
    }
    setJoining(true);
    try {
      const res = await apiFetch<{ familyId: string; familyName: string }>("/api/family/join", {
        method: "POST",
        body: { token },
      });
      setJoinInput("");
      await refreshAll(true);
      toast.success(`You joined ${res.familyName}`, {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: "Your vault stays private. Family members can now share selected items with you.",
      });
    } catch (err) {
      setJoinError(getErrorMessage(err, "Could not join this family group."));
    } finally {
      setJoining(false);
    }
  };

  const onCreateInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    setInviteError(null);
    setInviteBusy(true);
    try {
      const email = inviteEmail.trim();
      const res = await apiFetch<{ id: string; inviteUrl: string; expiresAt: string; email: string; emailSent: boolean }>(
        "/api/family/invites",
        { method: "POST", body: { email } },
      );
      setLatestInvite({ url: res.inviteUrl, email: res.email });
      setInviteEmail("");
      await refreshFamily();
      if (res.emailSent) {
        toast.success("Invitation email sent", { description: `An invite link was emailed to ${res.email}. It expires in 7 days.` });
      } else if (res.email) {
        toast.success("Invite link created", {
          description: "Email delivery is not configured for automatic invites here. Copy the link and send it yourself.",
        });
      } else {
        toast.success("Invite link created", { description: "Copy it and send it to the family member. It works once and expires in 7 days." });
      }
    } catch (err) {
      setInviteError(getErrorMessage(err, "Could not create an invite link."));
    } finally {
      setInviteBusy(false);
    }
  };

  const revokeInvite = async (id: string) => {
    setRevokeBusyId(id);
    try {
      await apiFetch(`/api/family/invites/${id}`, { method: "DELETE" });
      if (latestInvite && !family?.invites.some((i) => i.id === id)) setLatestInvite(null);
      await refreshFamily();
      toast.success("Invitation revoked");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not revoke the invitation."));
    } finally {
      setRevokeBusyId(null);
    }
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    setRemoveError(null);
    try {
      const res = await apiFetch<{ ok: boolean; revoked: number }>(`/api/family/members/${removeTarget.userId}`, {
        method: "DELETE",
      });
      setRemoveTarget(null);
      await refreshAll(true);
      toast.success("Member removed", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: `${res.revoked} share${res.revoked === 1 ? "" : "s"} revoked. Their own vault was not touched.`,
      });
    } catch (err) {
      setRemoveError(getErrorMessage(err, "Could not remove this member."));
    } finally {
      setRemoving(false);
    }
  };

  const confirmLeave = async () => {
    setLeaving(true);
    setLeaveError(null);
    try {
      const res = await apiFetch<{ ok: boolean; revoked: number }>("/api/family/leave", { method: "POST" });
      setLeaveOpen(false);
      setLatestInvite(null);
      await refreshAll(true);
      toast.success("You left the family group", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: `${res.revoked} share${res.revoked === 1 ? "" : "s"} revoked. Your own vault is still yours.`,
      });
    } catch (err) {
      setLeaveError(getErrorMessage(err, "Could not leave the family group."));
    } finally {
      setLeaving(false);
    }
  };

  if (loading && !family) {
    return (
      <div>
        <PageHeader eyebrow="Family" title="Family Members" description="Loading your family group…" />
        <div className="grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-[280px] rounded-xl" />
          <Skeleton className="h-[280px] rounded-xl" />
        </div>
      </div>
    );
  }

  if (!family?.family) {
    return (
      <div>
        <PageHeader
          eyebrow="Family"
          title="Family Members"
          description="A family group is how Secure Keep knows who you are allowed to share with. Every member still has a private vault."
        />

        <div className="grid items-start gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <span className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <UsersRound className="h-[19px] w-[19px]" />
              </span>
              <CardTitle>Create a family group</CardTitle>
              <CardDescription>
                You become the owner. You can invite members and remove them, but you never get access to their vault.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onCreate} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="family-name">Family name</Label>
                  <Input
                    id="family-name"
                    value={familyName}
                    onChange={(e) => {
                      setFamilyName(e.target.value);
                      setCreateError(null);
                    }}
                    placeholder="The Chen family"
                    maxLength={60}
                    disabled={creating}
                    aria-invalid={Boolean(createError)}
                  />
                  <FieldError>{createError}</FieldError>
                </div>
                <Button type="submit" className="w-full" disabled={creating}>
                  {creating ? (<><Loader2 className="animate-spin" /> Creating…</>) : (<><UsersRound /> Create family group</>)}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <span className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Link2 className="h-[19px] w-[19px]" />
              </span>
              <CardTitle>Join with an invite</CardTitle>
              <CardDescription>
                Open the invite link you received, or paste it here. Invites work once and expire after 7 days.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onJoin} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="join-input">Invite link or code</Label>
                  <Input
                    id="join-input"
                    value={joinInput}
                    onChange={(e) => {
                      setJoinInput(e.target.value);
                      setJoinError(null);
                    }}
                    placeholder="Paste the invite link"
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={joining}
                    aria-invalid={Boolean(joinError)}
                  />
                  <FieldError>{joinError}</FieldError>
                </div>
                <Button type="submit" variant="outline" className="w-full" disabled={joining}>
                  {joining ? (<><Loader2 className="animate-spin" /> Joining…</>) : (<>Join family group</>)}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="mt-5 flex items-start gap-3 rounded-xl border border-border bg-card/60 px-4 py-4 text-[13px] leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>
            <span className="font-medium text-foreground">Your vault stays yours.</span> Joining a family group does not
            reveal any of your credentials. Other members only see an item after you explicitly share it with them, and
            you can revoke access at any time.
          </span>
        </div>
      </div>
    );
  }

  const isOwner = family.role === "owner";
  const ownerName = family.members.find((m) => m.role === "owner")?.name ?? "the owner";

  return (
    <div>
      <PageHeader
        eyebrow="Family group"
        title={family.family.name}
        description={`${family.members.length} member${family.members.length === 1 ? "" : "s"} · Owner: ${ownerName}. Each member keeps a private vault, and sharing is always explicit.`}
        actions={
          !isOwner ? (
            <Button variant="destructive-outline" onClick={() => { setLeaveError(null); setLeaveOpen(true); }}>
              <LogOut /> Leave family
            </Button>
          ) : undefined
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Members</CardTitle>
              <CardDescription className="mt-1">People who can exchange shares with you.</CardDescription>
            </div>
            <Badge variant="secondary">{family.members.length}</Badge>
          </CardHeader>
          <CardContent className="pt-3">
            <ul className="divide-y divide-border/70">
              {family.members.map((member) => (
                <li key={member.userId} className="flex items-center gap-3 py-3.5 first:pt-1 last:pb-0">
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold", avatarTone(member.email))}>
                    {initials(member.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate text-sm font-semibold text-foreground">{member.name}</span>
                      {member.userId === user?.id && <Badge variant="secondary" className="px-2 py-0 text-[10.5px]">You</Badge>}
                      {member.role === "owner" && <Badge className="px-2 py-0 text-[10.5px]">Owner</Badge>}
                    </div>
                    <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{member.email}</p>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">Joined {formatDate(member.joinedAt)}</p>
                  </div>
                  {isOwner && member.role !== "owner" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => { setRemoveError(null); setRemoveTarget(member); }}
                      className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Remove ${member.name}`}
                      title="Remove member"
                    >
                      <UserMinus />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {family.members.length === 1 && (
              <p className="mt-3 rounded-xl bg-muted/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                You are the only member so far. Create an invite link to bring someone in.
              </p>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          {isOwner ? (
            <Card>
              <CardHeader>
                <CardTitle>Invite a family member</CardTitle>
                <CardDescription>
                  Create a single-use link. Add an email if you want Secure Keep to send it when email delivery is set up.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={onCreateInvite} noValidate className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="invite-email">Email <span className="font-normal text-muted-foreground">(optional)</span></Label>
                    <Input
                      id="invite-email"
                      type="email"
                      inputMode="email"
                      value={inviteEmail}
                      onChange={(e) => {
                        setInviteEmail(e.target.value);
                        setInviteError(null);
                      }}
                      placeholder="leo@example.com"
                      autoCapitalize="none"
                      spellCheck={false}
                      disabled={inviteBusy}
                    />
                  </div>
                  {inviteError && <FieldError>{inviteError}</FieldError>}
                  <Button type="submit" className="w-full" disabled={inviteBusy}>
                    {inviteBusy ? (<><Loader2 className="animate-spin" /> Creating link…</>) : (<><UserPlus /> Create invite link</>)}
                  </Button>
                </form>

                {latestInvite && (
                  <div className="mt-4 rounded-xl border border-primary/25 bg-primary/[0.04] p-3.5">
                    <p className="text-[12.5px] font-semibold text-foreground">
                      {latestInvite.email ? `Invite link for ${latestInvite.email}` : "New invite link"}
                    </p>
                    <p className="mt-1.5 break-all rounded-lg border border-border bg-card px-2.5 py-2 font-mono text-[11.5px] leading-relaxed text-muted-foreground">
                      {latestInvite.url}
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        onClick={() => void copy(latestInvite.url, "Invite link copied")}
                      >
                        <Copy /> Copy link
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setLatestInvite(null)}>
                        Done
                      </Button>
                    </div>
                    <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                      Send it privately. The link works once, expires in 7 days, and lets the holder join this family
                      group with their own account.
                    </p>
                  </div>
                )}

                {family.invites.length > 0 && (
                  <div className="mt-5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                      Active invitations
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {family.invites.map((invite) => (
                        <li key={invite.id} className="flex items-center gap-2 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-medium text-foreground">{invite.email || "Open invite link"}</p>
                            <p className="text-[11.5px] text-muted-foreground">Expires {relativeTime(invite.expiresAt)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void revokeInvite(invite.id)}
                            disabled={revokeBusyId === invite.id}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                            aria-label="Revoke invitation"
                            title="Revoke invitation"
                          >
                            {revokeBusyId === invite.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-[16px] w-[16px]" />}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Your family group</CardTitle>
                <CardDescription>
                  {ownerName} manages invitations and membership. You can share your own credentials with any member
                  here, and they can share theirs with you.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-start gap-2.5 rounded-xl bg-muted/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  Leaving the group revokes every share between you and the other members. Your own vault is not
                  affected.
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="bg-card/60">
            <CardContent className="pt-5 sm:pt-6">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
                  <ShieldCheck className="h-[19px] w-[19px]" />
                </span>
                <div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">What the owner can and cannot do</h2>
                  <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-muted-foreground">
                    <li>• Invite people, remove them, and revoke invite links.</li>
                    <li>• Share their own credentials with you, and revoke those shares.</li>
                    <li>• <span className="font-medium text-foreground">Cannot</span> open your vault, read your items, or recover your password.</li>
                    <li>• <span className="font-medium text-foreground">Cannot</span> see which items you have not shared with them.</li>
                  </ul>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Remove member confirm */}
      <Dialog open={Boolean(removeTarget)} onOpenChange={(open) => !open && !removing && setRemoveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <UserMinus className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Remove {removeTarget?.name}?</DialogTitle>
            <DialogDescription>
              {removeTarget?.name} will leave {family.family.name}. Every share between this member and the family will
              be revoked. Their own vault is not touched, and items they already viewed or copied cannot be recalled.
            </DialogDescription>
          </DialogHeader>
          {removeError && (
            <div className="px-5 sm:px-6">
              <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">{removeError}</div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveTarget(null)} disabled={removing}>Cancel</Button>
            <Button variant="destructive" onClick={() => void confirmRemove()} disabled={removing}>
              {removing ? (<><Loader2 className="animate-spin" /> Removing…</>) : (<><UserMinus /> Remove member</>)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Leave family confirm */}
      <Dialog open={leaveOpen} onOpenChange={(open) => !open && !leaving && setLeaveOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <LogOut className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Leave {family.family.name}?</DialogTitle>
            <DialogDescription>
              Every share between you and the other members will be revoked. Shared items disappear from both sides.
              Your own vault stays intact, and items already viewed or copied cannot be recalled.
            </DialogDescription>
          </DialogHeader>
          {leaveError && (
            <div className="px-5 sm:px-6">
              <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">{leaveError}</div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeaveOpen(false)} disabled={leaving}>Stay</Button>
            <Button variant="destructive" onClick={() => void confirmLeave()} disabled={leaving}>
              {leaving ? (<><Loader2 className="animate-spin" /> Leaving…</>) : (<><LogOut /> Leave family</>)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
