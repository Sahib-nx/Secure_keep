"use client";

import * as React from "react";
import { Copy, ExternalLink, Eye, EyeOff, Pencil, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { FolderIconView } from "@/components/vault/folder-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { getErrorMessage } from "@/lib/api";
import { resolveEntryFolderId } from "@/lib/folders";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCopy } from "@/hooks/use-copy";
import { avatarTone, formatDateTime, hostnameFromUrl, monogram, safeExternalUrl } from "@/lib/format";
import type { DecryptedEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-border/70 py-3.5 last:border-b-0">
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
      <div className="mt-1.5 text-[14.5px] leading-relaxed text-foreground">{children}</div>
    </div>
  );
}

export function CredentialDetailDialog({
  entry,
  open,
  onOpenChange,
  onEdit,
  onShare,
  onDelete,
}: {
  entry: DecryptedEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (entry: DecryptedEntry) => void;
  onShare: (entry: DecryptedEntry) => void;
  onDelete?: (entry: DecryptedEntry) => void;
}) {
  const { copy } = useCopy();
  const { folders, moveEntry } = useVault();
  const [visible, setVisible] = React.useState(false);
  const [moveBusy, setMoveBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) setVisible(false);
  }, [open]);

  if (!entry) return null;
  const externalUrl = safeExternalUrl(entry.url);
  const folderId = resolveEntryFolderId(entry.folderId, folders);
  const folder = folderId ? folders.find((f) => f.id === folderId) ?? null : null;

  const changeFolder = async (next: string) => {
    if (moveBusy) return;
    setMoveBusy(true);
    try {
      await moveEntry(entry.id, next || null);
      const target = next ? folders.find((f) => f.id === next)?.name : null;
      toast.success(target ? `Moved to ${target}` : "Moved to Uncategorized");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not move this credential."));
    } finally {
      setMoveBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent variant="sheet" className="sm:max-w-[540px]">
        <DialogHeader>
          <div className="flex items-start gap-3.5 pr-8">
            <span
              className={cn(
                "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[18px] font-semibold",
                avatarTone(entry.name + entry.id),
              )}
            >
              {monogram(entry.name)}
            </span>
            <div className="min-w-0 pt-0.5">
              <DialogTitle className="truncate text-[19px]">{entry.name}</DialogTitle>
              <DialogDescription className="mt-0.5 truncate text-[13px]">
                {hostnameFromUrl(entry.url) || entry.folder || "Credential"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="overflow-y-auto px-5 sm:px-6">
          <div className="border-t border-border/70">
            <DetailRow label="Username or email">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-all">{entry.username || <span className="text-muted-foreground">Not set</span>}</span>
                {entry.username && (
                  <button
                    type="button"
                    onClick={() => void copy(entry.username, "Username copied")}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Copy username"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                )}
              </div>
            </DetailRow>

            <DetailRow label="Password">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-all font-mono text-[14px] tracking-[0.02em]">
                  {visible ? entry.password : "••••••••••••••••"}
                </span>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setVisible((v) => !v)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={visible ? "Hide password" : "Show password"}
                  >
                    {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copy(entry.password, "Password copied", { sensitive: true })}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Copy password"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </DetailRow>

            {entry.url && (
              <DetailRow label="Website">
                {externalUrl ? (
                  <a
                    href={externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 break-all font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {hostnameFromUrl(entry.url)} <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                ) : (
                  <span className="break-all">{entry.url}</span>
                )}
              </DetailRow>
            )}

            {entry.notes && (
              <DetailRow label="Notes">
                <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-foreground/90">{entry.notes}</p>
              </DetailRow>
            )}

            <DetailRow label="Organization">
              <div className="flex flex-wrap items-center gap-1.5">
                {folder ? (
                  <Badge variant="secondary" className="gap-1">
                    <FolderIconView icon={folder.icon} className="h-3 w-3" />
                    {folder.name}
                  </Badge>
                ) : (
                  <Badge variant="outline">Uncategorized</Badge>
                )}
                {entry.tags.map((tag) => (
                  <Badge key={tag} variant="outline">#{tag}</Badge>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="text-[12px] text-muted-foreground">Move to</span>
                <Select
                  value={folderId ?? ""}
                  onChange={(e) => void changeFolder(e.target.value)}
                  disabled={moveBusy}
                  aria-label={`Move ${entry.name} to folder`}
                  className="h-9 max-w-[200px] text-[13px]"
                >
                  <option value="">Uncategorized</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </Select>
                {moveBusy && <span className="text-[12px] text-muted-foreground">Saving…</span>}
              </div>
            </DetailRow>

            <DetailRow label="History">
              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <div>
                  <p className="text-muted-foreground">Created</p>
                  <p className="mt-0.5 font-medium">{formatDateTime(entry.createdAt)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Last updated</p>
                  <p className="mt-0.5 font-medium">{formatDateTime(entry.updatedAt)}</p>
                </div>
              </div>
            </DetailRow>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-6">
          {onDelete && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onDelete(entry)}
              className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
              aria-label={`Delete ${entry.name}`}
              title="Delete credential"
            >
              <Trash2 />
            </Button>
          )}
          <Button type="button" variant="outline" className="flex-1" onClick={() => onShare(entry)}>
            <Share2 /> Share
          </Button>
          <Button type="button" className="flex-1" onClick={() => onEdit(entry)}>
            <Pencil /> Edit
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
