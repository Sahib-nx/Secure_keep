"use client";

import * as React from "react";
import { Copy, ExternalLink, Eye, EyeOff, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCopy } from "@/hooks/use-copy";
import { avatarTone, formatDateTime, hostnameFromUrl, monogram, safeExternalUrl } from "@/lib/format";
import type { DecryptedSharedEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

export function SharedDetailDialog({
  entry,
  open,
  onOpenChange,
}: {
  entry: DecryptedSharedEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { copy } = useCopy();
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    if (!open) setVisible(false);
  }, [open]);
  if (!entry) return null;
  const externalUrl = safeExternalUrl(entry.url);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent variant="sheet" className="sm:max-w-[540px]">
        <DialogHeader>
          <div className="flex items-start gap-3.5 pr-8">
            <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[18px] font-semibold", avatarTone(entry.name + entry.entryId))}>
              {monogram(entry.name)}
            </span>
            <div className="min-w-0 pt-0.5">
              <DialogTitle className="truncate text-[19px]">{entry.name}</DialogTitle>
              <DialogDescription className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                <span>Shared by {entry.ownerName}</span>
                <Badge variant="secondary" className="gap-1 px-2 py-0 text-[10.5px]">
                  <Lock className="h-2.5 w-2.5" /> Read-only
                </Badge>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="overflow-y-auto px-5 sm:px-6">
          <div className="border-t border-border/70">
            <div className="border-b border-border/70 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Username or email</p>
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <span className="min-w-0 break-all text-[14.5px]">{entry.username || <span className="text-muted-foreground">Not set</span>}</span>
                {entry.username && (
                  <button type="button" onClick={() => void copy(entry.username, "Username copied")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Copy username">
                    <Copy className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <div className="border-b border-border/70 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Password</p>
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <span className="min-w-0 break-all font-mono text-[14px] tracking-[0.02em]">{visible ? entry.password : "••••••••••••••••"}</span>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button type="button" onClick={() => setVisible((v) => !v)} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={visible ? "Hide password" : "Show password"}>
                    {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button type="button" onClick={() => void copy(entry.password, "Password copied", { sensitive: true })} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Copy password">
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
            {entry.url && (
              <div className="border-b border-border/70 py-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Website</p>
                <div className="mt-1.5">
                  {externalUrl ? (
                    <a href={externalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 break-all text-[14.5px] font-medium text-primary underline-offset-4 hover:underline">
                      {hostnameFromUrl(entry.url)} <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  ) : (
                    <span className="break-all text-[14.5px]">{entry.url}</span>
                  )}
                </div>
              </div>
            )}
            {entry.notes && (
              <div className="border-b border-border/70 py-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Notes</p>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-foreground/90">{entry.notes}</p>
              </div>
            )}
            <div className="border-b border-border/70 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Organization</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {entry.tags.map((tag) => (
                  <Badge key={tag} variant="outline">#{tag}</Badge>
                ))}
                {entry.tags.length === 0 && <span className="text-[14px] text-muted-foreground">No tags</span>}
              </div>
              <p className="mt-1.5 text-[12px] text-muted-foreground">The owner&apos;s folders stay private and are not shared.</p>
            </div>
            <div className="py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Sharing</p>
              <div className="mt-1.5 grid grid-cols-2 gap-3 text-[13px]">
                <div>
                  <p className="text-muted-foreground">Shared with you</p>
                  <p className="mt-0.5 font-medium">{formatDateTime(entry.sharedAt)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Owner last updated</p>
                  <p className="mt-0.5 font-medium">{formatDateTime(entry.updatedAt)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="shrink-0 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-1 text-center text-[12px] leading-relaxed text-muted-foreground sm:px-6 sm:pb-6">
          Only {entry.ownerName} can edit this item. If they revoke access, it disappears from your list. Copies you
          already made cannot be recalled.
        </div>
      </DialogContent>
    </Dialog>
  );
}
