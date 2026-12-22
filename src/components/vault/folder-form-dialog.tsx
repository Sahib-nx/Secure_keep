"use client";

import * as React from "react";
import { FolderPlus, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FolderIconView } from "@/components/vault/folder-icon";
import { getErrorMessage } from "@/lib/api";
import { FOLDER_ICON_IDS, FOLDER_ICON_LABELS, FOLDER_NAME_MAX } from "@/lib/constants";
import { sanitizeFolderName } from "@/lib/folders";
import { cn } from "@/lib/utils";

export function FolderFormDialog({
  open,
  onOpenChange,
  mode,
  initialName = "",
  initialIcon = "folder",
  takenNames,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "rename";
  initialName?: string;
  initialIcon?: string;
  /** Lowercase names already used by the user's other folders. */
  takenNames: string[];
  onSubmit: (name: string, icon: string) => Promise<void>;
}) {
  const [name, setName] = React.useState(initialName);
  const [icon, setIcon] = React.useState(initialIcon);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName(initialName);
    setIcon(initialIcon);
    setError(null);
    setBusy(false);
  }, [open, initialName, initialIcon]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = sanitizeFolderName(name);
    if (!clean) {
      setError("Enter a folder name.");
      return;
    }
    if (takenNames.includes(clean.toLowerCase())) {
      setError("You already have a folder with this name.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(clean, icon);
      onOpenChange(false);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the folder. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {mode === "create" ? <FolderPlus className="h-[18px] w-[18px]" /> : <Pencil className="h-[18px] w-[18px]" />}
          </div>
          <DialogTitle>{mode === "create" ? "New folder" : "Rename folder"}</DialogTitle>
          <DialogDescription>
            Folder names and icons are encrypted on this device before they are saved. Only you can read them.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="folder-name">Folder name</Label>
            <Input
              id="folder-name"
              name="folderName"
              placeholder="Work"
              autoComplete="off"
              value={name}
              maxLength={FOLDER_NAME_MAX}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              disabled={busy}
              aria-invalid={Boolean(error)}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label>Icon</Label>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6" role="group" aria-label="Folder icon">
              {FOLDER_ICON_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setIcon(id)}
                  disabled={busy}
                  aria-pressed={icon === id}
                  title={FOLDER_ICON_LABELS[id]}
                  aria-label={FOLDER_ICON_LABELS[id]}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    icon === id
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-border bg-background/40 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <FolderIconView icon={id} className="h-[18px] w-[18px]" />
                </button>
              ))}
            </div>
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
                  <Loader2 className="animate-spin" /> Saving…
                </>
              ) : mode === "create" ? (
                <>
                  <FolderPlus /> Create folder
                </>
              ) : (
                <>
                  <Pencil /> Save changes
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
