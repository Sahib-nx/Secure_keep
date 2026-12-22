"use client";

import * as React from "react";
import { FolderInput, KeyRound, MoreHorizontal, Pencil, Share2, Star, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCopy } from "@/hooks/use-copy";
import { getErrorMessage } from "@/lib/api";
import { resolveEntryFolderId } from "@/lib/folders";
import { FolderIconView } from "@/components/vault/folder-icon";
import { avatarTone, hostnameFromUrl, monogram } from "@/lib/format";
import type { DecryptedEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

export function CredentialCard({
  entry,
  onOpen,
  onEdit,
  onDelete,
  onShare,
  onMove,
}: {
  entry: DecryptedEntry;
  onOpen: (entry: DecryptedEntry) => void;
  onEdit: (entry: DecryptedEntry) => void;
  onDelete: (entry: DecryptedEntry) => void;
  onShare: (entry: DecryptedEntry) => void;
  onMove: (entry: DecryptedEntry) => void;
}) {
  const { updateEntry, folders } = useVault();
  const { copy } = useCopy();
  const [starBusy, setStarBusy] = React.useState(false);
  const subtitle = entry.username || hostnameFromUrl(entry.url) || "No username";
  const folderId = resolveEntryFolderId(entry.folderId, folders);
  const folder = folderId ? folders.find((f) => f.id === folderId) ?? null : null;

  const toggleFavorite = async () => {
    if (starBusy) return;
    setStarBusy(true);
    try {
      await updateEntry(entry.id, {
        name: entry.name,
        url: entry.url,
        username: entry.username,
        password: entry.password,
        notes: entry.notes,
        folderId: entry.folderId ?? null,
        tags: entry.tags,
        favorite: !entry.favorite,
      });
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not update this credential."));
    } finally {
      setStarBusy(false);
    }
  };

  return (
    <article className="group flex flex-col rounded-xl border border-border bg-card p-4 shadow-card transition-[border-color,box-shadow] duration-150 hover:border-primary/25 hover:shadow-float">
      <button
        type="button"
        onClick={() => onOpen(entry)}
        className="flex min-w-0 items-start gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`View details for ${entry.name}`}
      >
        <span
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[16px] font-semibold",
            avatarTone(entry.name + entry.id),
          )}
        >
          {monogram(entry.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold leading-snug tracking-[-0.01em] text-foreground">
            {entry.name}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{subtitle}</span>
        </span>
      </button>

      <div className="mt-4 flex min-h-10 items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {folder && (
            <Badge variant="secondary" className="max-w-[120px] gap-1 truncate px-2 py-0 text-[11px] font-normal">
              <FolderIconView icon={folder.icon} className="h-3 w-3 shrink-0" />
              <span className="truncate">{folder.name}</span>
            </Badge>
          )}
          {entry.tags.slice(0, 1).map((tag) => (
            <Badge key={tag} variant="outline" className="max-w-[86px] truncate px-2 py-0 text-[11px] font-normal">
              #{tag}
            </Badge>
          ))}
          {entry.tags.length > 1 && (
            <span className="shrink-0 text-[11px] text-muted-foreground">+{entry.tags.length - 1}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => void copy(entry.username, "Username copied")}
            title="Copy username"
            aria-label={`Copy username for ${entry.name}`}
            disabled={!entry.username}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          >
            <UserRound className="h-[17px] w-[17px]" />
          </button>
          <button
            type="button"
            onClick={() => void copy(entry.password, "Password copied", { sensitive: true })}
            title="Copy password"
            aria-label={`Copy password for ${entry.name}`}
            disabled={!entry.password}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          >
            <KeyRound className="h-[17px] w-[17px]" />
          </button>
          <button
            type="button"
            onClick={() => void toggleFavorite()}
            title={entry.favorite ? "Remove from favorites" : "Add to favorites"}
            aria-label={entry.favorite ? `Remove ${entry.name} from favorites` : `Add ${entry.name} to favorites`}
            aria-pressed={entry.favorite}
            disabled={starBusy}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <Star className={cn("h-[17px] w-[17px]", entry.favorite && "fill-accent text-accent")} />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                title="More actions"
                aria-label={`More actions for ${entry.name}`}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MoreHorizontal className="h-[18px] w-[18px]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onOpen(entry)}>
                <KeyRound /> View details
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onEdit(entry)}>
                <Pencil /> Edit credential
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onMove(entry)}>
                <FolderInput /> Move to folder
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onShare(entry)}>
                <Share2 /> Share with family
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => onDelete(entry)}
                className="text-destructive focus:text-destructive [&_svg]:text-destructive"
              >
                <Trash2 /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </article>
  );
}
