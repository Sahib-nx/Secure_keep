"use client";

import * as React from "react";
import { FolderInput, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getErrorMessage } from "@/lib/api";
import { resolveEntryFolderId } from "@/lib/folders";
import type { DecryptedEntry } from "@/lib/types";

/** Moves one credential to another folder (or Uncategorized) by updating it in place. */
export function MoveCredentialDialog({
  entry,
  open,
  onOpenChange,
}: {
  entry: DecryptedEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { folders, moveEntry } = useVault();
  const [target, setTarget] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const currentFolderId = entry ? resolveEntryFolderId(entry.folderId, folders) : null;

  React.useEffect(() => {
    if (!open) return;
    setTarget(currentFolderId ?? "");
    setError(null);
    setBusy(false);
  }, [open, entry?.id, currentFolderId]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!entry) return;
    const nextFolderId = target || null;
    if (nextFolderId === currentFolderId) {
      onOpenChange(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await moveEntry(entry.id, nextFolderId);
      const folderName = nextFolderId ? folders.find((f) => f.id === nextFolderId)?.name : null;
      toast.success("Credential moved", {
        description: folderName ? `“${entry.name}” is now in ${folderName}.` : `“${entry.name}” is now Uncategorized.`,
      });
      onOpenChange(false);
    } catch (err) {
      setError(getErrorMessage(err, "Could not move this credential. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <FolderInput className="h-[18px] w-[18px]" />
          </div>
          <DialogTitle>Move to folder</DialogTitle>
          <DialogDescription>
            {entry ? (
              <>
                Choose a folder for “{entry.name}”. The credential keeps its history and sharing. It is updated in
                place, so no copy is made.
              </>
            ) : (
              ""
            )}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="move-folder-select">Folder</Label>
            <Select
              id="move-folder-select"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              disabled={busy}
            >
              <option value="">Uncategorized</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </Select>
            {folders.length === 0 && (
              <p className="text-[12.5px] text-muted-foreground">
                You have no folders yet. Create one in the Folders section of My Vault.
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="text-[12.5px] text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="animate-spin" /> Moving…
                </>
              ) : (
                <>
                  <FolderInput /> Move credential
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
