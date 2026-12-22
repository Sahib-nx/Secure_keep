"use client";

import * as React from "react";
import { CheckCircle2, Loader2, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label, FieldError, FieldHint } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { getErrorMessage } from "@/lib/api";
import { NOTE_CATEGORIES } from "@/lib/constants";
import { parseTags } from "@/lib/format";
import type { DecryptedNote, NotePayload } from "@/lib/types";

export function NoteEditorDialog({
  open,
  onOpenChange,
  note,
  onRequestDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  note: DecryptedNote | null;
  onRequestDelete: (note: DecryptedNote) => void;
}) {
  const { createNote, updateNote } = useVault();
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");
  const [category, setCategory] = React.useState<string>("Personal");
  const [tagsInput, setTagsInput] = React.useState("");
  const [favorite, setFavorite] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [titleError, setTitleError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setTitle(note?.title ?? "");
    setContent(note?.content ?? "");
    setCategory(note?.category ?? "Personal");
    setTagsInput(note?.tags.join(", ") ?? "");
    setFavorite(note?.favorite ?? false);
    setError(null);
    setTitleError(null);
  }, [open, note]);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!title.trim()) {
      setTitleError("Give this note a title.");
      return;
    }
    if (title.trim().length > 120) {
      setTitleError("Use 120 characters or fewer.");
      return;
    }
    setTitleError(null);
    const payload: NotePayload = {
      title: title.trim(),
      content,
      category,
      tags: parseTags(tagsInput),
      favorite,
    };
    setBusy(true);
    try {
      if (note) {
        await updateNote(note.id, payload);
        toast.success("Saved successfully", {
          icon: <CheckCircle2 className="h-4 w-4 text-success" />,
          description: "Your note was re-encrypted and saved.",
        });
      } else {
        await createNote(payload);
        toast.success("Saved successfully", {
          icon: <CheckCircle2 className="h-4 w-4 text-success" />,
          description: "Your note was encrypted and added to your vault.",
        });
      }
      onOpenChange(false);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save this note. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent variant="sheet" className="sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>{note ? "Edit secure note" : "New secure note"}</DialogTitle>
          <DialogDescription>
            The title, content, category, and tags are all encrypted before they are saved.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="overflow-y-auto px-5 pb-1 sm:px-6">
            {error && (
              <div role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">
                {error}
              </div>
            )}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="note-title">Title</Label>
                <Input
                  id="note-title"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleError(null);
                  }}
                  placeholder="Home alarm recovery codes"
                  maxLength={120}
                  aria-invalid={Boolean(titleError)}
                  disabled={busy}
                  autoFocus
                />
                <FieldError>{titleError}</FieldError>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="note-category">Category</Label>
                  <Select id="note-category" value={category} onChange={(e) => setCategory(e.target.value)} disabled={busy}>
                    {NOTE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="note-tags">Tags</Label>
                  <Input
                    id="note-tags"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="home, codes"
                    disabled={busy}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="note-content">Note</Label>
                <Textarea
                  id="note-content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write anything confidential here. Recovery codes, serial numbers, family details…"
                  className="min-h-[230px] font-[inherit] text-[15px] leading-relaxed sm:min-h-[280px]"
                  maxLength={50000}
                  disabled={busy}
                />
                <FieldHint>{content.length.toLocaleString()} characters. Stored only as ciphertext.</FieldHint>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background/50 px-4 py-3">
                <div>
                  <Label htmlFor="note-favorite" className="cursor-pointer text-sm">Mark as favorite</Label>
                  <p className="mt-1 text-[12.5px] text-muted-foreground">Keep important notes easy to find.</p>
                </div>
                <Switch id="note-favorite" checked={favorite} onCheckedChange={setFavorite} disabled={busy} />
              </div>
            </div>
          </div>

          <DialogFooter className="sm:justify-between">
            <div>
              {note && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => onRequestDelete(note)}
                  disabled={busy}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label="Delete note"
                  title="Delete note"
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy} className="sm:min-w-[150px]">
                {busy ? (
                  <>
                    <Loader2 className="animate-spin" /> Encrypting and saving…
                  </>
                ) : (
                  <>
                    <Save /> {note ? "Save changes" : "Save note"}
                  </>
                )}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
