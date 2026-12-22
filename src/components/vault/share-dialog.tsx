"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, ShieldCheck, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { useVault } from "@/components/vault-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { getErrorMessage } from "@/lib/api";
import { avatarTone, initials } from "@/lib/format";
import type { DecryptedEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ShareDialog({
  entry,
  open,
  onOpenChange,
}: {
  entry: DecryptedEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user } = useAuth();
  const { family, sharedByMe, shareEntry } = useVault();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const previous = React.useMemo(() => {
    if (!entry) return new Set<string>();
    const group = sharedByMe.find((s) => s.entryId === entry.id);
    return new Set(group?.shares.map((s) => s.recipientId) ?? []);
  }, [entry, sharedByMe]);

  React.useEffect(() => {
    if (open && entry) {
      setSelected(new Set(previous));
      setError(null);
    }
  }, [open, entry, previous]);

  if (!entry) return null;

  const others = (family?.members ?? []).filter((m) => m.userId !== user?.id);
  const removing = Array.from(previous).some((id) => !selected.has(id));
  const adding = Array.from(selected).some((id) => !previous.has(id));

  const toggle = (id: string) => {
    setError(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const onSave = async () => {
    if (!adding && !removing) {
      onOpenChange(false);
      toast.info("No sharing changes");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await shareEntry(entry.id, Array.from(selected));
      toast.success("Sharing updated", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: removing
          ? "Access was revoked and the item key was rotated for future reads."
          : "New sealed key envelopes were created for the selected family members.",
      });
      onOpenChange(false);
    } catch (err) {
      setError(getErrorMessage(err, "Could not update sharing. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent variant="sheet">
        <DialogHeader>
          <DialogTitle>Share “{entry.name}”</DialogTitle>
          <DialogDescription>
            Choose who can view and copy this credential. They cannot edit it, and your other items stay private.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-y-auto px-5 py-2 sm:px-6">
          {!family?.family ? (
            <EmptyState
              icon={<UsersRound />}
              title="Start a family group first"
              description="Sharing works inside a family group. Create one, then invite the person you want to share with."
              className="border-0 bg-transparent px-2 py-6"
              action={
                <Button asChild variant="outline">
                  <Link href="/app/family" onClick={() => onOpenChange(false)}>
                    Go to Family Members
                  </Link>
                </Button>
              }
            />
          ) : others.length === 0 ? (
            <EmptyState
              icon={<UsersRound />}
              title="No one else is here yet"
              description="Invite a family member with a link. Once they join with their own account, you can share selected credentials with them."
              className="border-0 bg-transparent px-2 py-6"
              action={
                <Button asChild variant="outline">
                  <Link href="/app/family" onClick={() => onOpenChange(false)}>
                    Invite a family member
                  </Link>
                </Button>
              }
            />
          ) : (
            <>
              <div className="space-y-2">
                {others.map((member) => {
                  const checked = selected.has(member.userId);
                  const wasShared = previous.has(member.userId);
                  return (
                    <label
                      key={member.userId}
                      htmlFor={`share-${member.userId}`}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors",
                        checked ? "border-primary/35 bg-primary/[0.05]" : "border-border bg-background/40 hover:bg-muted/50",
                      )}
                    >
                      <Checkbox
                        id={`share-${member.userId}`}
                        checked={checked}
                        onCheckedChange={() => toggle(member.userId)}
                        disabled={busy}
                      />
                      <span
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold",
                          avatarTone(member.email),
                        )}
                      >
                        {initials(member.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-foreground">{member.name}</span>
                          {wasShared && (
                            <span className="shrink-0 text-[11px] font-medium text-success">Has access</span>
                          )}
                        </span>
                        <span className="block truncate text-[12.5px] text-muted-foreground">{member.email}</span>
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-muted/70 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  Saving creates a fresh item key and re-encrypts this credential. Removed members lose their key
                  envelope, but anything they already viewed or copied cannot be recalled.
                </span>
              </div>
              {removing && (
                <p className="mt-2.5 text-[12.5px] leading-relaxed text-warning">
                  You are removing access from at least one person. The item key will be rotated when you save.
                </p>
              )}
              {error && (
                <div role="alert" className="mt-3 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">
                  {error}
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void onSave()} disabled={busy || !family?.family || others.length === 0}>
            {busy ? (
              <>
                <Loader2 className="animate-spin" /> Encrypting keys…
              </>
            ) : (
              <>Save sharing</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
