"use client";

import * as React from "react";
import { CheckCircle2, FileText, Loader2, Plus, Search, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { NoteEditorDialog } from "@/components/notes/note-editor-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { getErrorMessage } from "@/lib/api";
import { NOTE_CATEGORIES } from "@/lib/constants";
import { relativeTime, truncate } from "@/lib/format";
import type { DecryptedNote } from "@/lib/types";
import { cn } from "@/lib/utils";

function categoryVariant(category: string): "default" | "secondary" | "outline" | "success" | "warning" | "danger" | "accent" {
  switch (category) {
    case "Recovery":
      return "warning";
    case "Finance":
      return "success";
    case "Medical":
      return "danger";
    case "Family":
      return "default";
    case "Personal":
      return "secondary";
    default:
      return "outline";
  }
}

export default function NotesPage() {
  const { notes, loading, updateNote, deleteNote } = useVault();
  const [query, setQuery] = React.useState("");
  const [category, setCategory] = React.useState("all");
  const [favoritesOnly, setFavoritesOnly] = React.useState(false);
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingNote, setEditingNote] = React.useState<DecryptedNote | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<DecryptedNote | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [starBusy, setStarBusy] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => (favoritesOnly ? n.favorite : true))
      .filter((n) => (category === "all" ? true : n.category === category))
      .filter((n) => !q || [n.title, n.content, n.category, ...n.tags].join(" ").toLowerCase().includes(q))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [notes, query, category, favoritesOnly]);

  const openNew = () => {
    setEditingNote(null);
    setEditorOpen(true);
  };

  const openEdit = (note: DecryptedNote) => {
    setEditingNote(note);
    setEditorOpen(true);
  };

  const toggleFavorite = async (note: DecryptedNote) => {
    if (starBusy) return;
    setStarBusy(note.id);
    try {
      await updateNote(note.id, {
        title: note.title,
        content: note.content,
        category: note.category,
        tags: note.tags,
        favorite: !note.favorite,
      });
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not update this note."));
    } finally {
      setStarBusy(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteNote(deleteTarget.id);
      toast.success("Note deleted", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: `“${deleteTarget.title}” was removed from your vault.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(getErrorMessage(err, "Could not delete this note. Please try again."));
    } finally {
      setDeleting(false);
    }
  };

  const filtersActive = Boolean(query.trim()) || category !== "all" || favoritesOnly;

  return (
    <div>
      <PageHeader
        eyebrow="Private notes"
        title="Secure Notes"
        description="Recovery codes, documents, and family details, encrypted just like your passwords."
        actions={
          <Button onClick={openNew}>
            <Plus /> New note
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[176px] rounded-xl" />
          ))}
        </div>
      ) : notes.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="A safe place for the important bits"
          description="Keep recovery codes, insurance details, pet instructions, or anything else you want encrypted. Only you can read your notes."
          action={
            <Button onClick={openNew}>
              <Plus /> Write your first note
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-5 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search notes"
                aria-label="Search notes"
                className="h-12 pl-10 pr-10 text-[15px] md:h-11"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category" className="w-[calc(50%-4px)] sm:w-[160px]">
                <option value="all">All categories</option>
                {NOTE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
              <button
                type="button"
                onClick={() => setFavoritesOnly((v) => !v)}
                aria-pressed={favoritesOnly}
                className={cn(
                  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-10",
                  favoritesOnly ? "border-accent/40 bg-accent-soft text-accent" : "border-input bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Star className={cn("h-4 w-4", favoritesOnly && "fill-accent")} /> Favorites
              </button>
              <span className="ml-auto text-[12.5px] text-muted-foreground">{filtered.length} of {notes.length}</span>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title="No notes match"
              description="Try a different search, category, or clear the favorites filter."
              action={<Button variant="outline" onClick={() => { setQuery(""); setCategory("all"); setFavoritesOnly(false); }}>Clear filters</Button>}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((note) => (
                <article key={note.id} className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-card transition-[border-color,box-shadow] hover:border-primary/25 hover:shadow-float">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant={categoryVariant(note.category)}>{note.category}</Badge>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(note)}
                      disabled={starBusy === note.id}
                      aria-label={note.favorite ? `Remove ${note.title} from favorites` : `Add ${note.title} to favorites`}
                      aria-pressed={note.favorite}
                      className="-mr-1 -mt-1 flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                    >
                      <Star className={cn("h-[17px] w-[17px]", note.favorite && "fill-accent text-accent")} />
                    </button>
                  </div>
                  <button type="button" onClick={() => openEdit(note)} className="mt-2 flex-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Open note ${note.title}`}>
                    <h2 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-foreground">{note.title}</h2>
                    <p className="mt-1.5 line-clamp-4 whitespace-pre-line text-[13.5px] leading-relaxed text-muted-foreground">
                      {note.content.trim() ? truncate(note.content, 240) : "No content yet."}
                    </p>
                  </button>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {note.tags.slice(0, 2).map((tag) => (
                        <Badge key={tag} variant="outline" className="max-w-[86px] truncate px-2 py-0 text-[11px] font-normal">#{tag}</Badge>
                      ))}
                      {note.tags.length > 2 && <span className="text-[11px] text-muted-foreground">+{note.tags.length - 2}</span>}
                      {note.tags.length === 0 && <span className="text-[11.5px] text-muted-foreground">Edited {relativeTime(note.updatedAt)}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => openEdit(note)}
                      className="shrink-0 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-primary transition-colors hover:bg-primary/10"
                    >
                      Open
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <NoteEditorDialog
        open={editorOpen}
        onOpenChange={(open) => {
          setEditorOpen(open);
          if (!open) setEditingNote(null);
        }}
        note={editingNote}
        onRequestDelete={(note) => {
          setEditorOpen(false);
          setEditingNote(null);
          setDeleteError(null);
          setDeleteTarget(note);
        }}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && !deleting && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <Trash2 className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Delete note?</DialogTitle>
            <DialogDescription>
              “{deleteTarget?.title}” will be removed from your vault. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <div className="px-5 sm:px-6">
              <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">{deleteError}</div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>Keep it</Button>
            <Button variant="destructive" onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? (<><Loader2 className="animate-spin" /> Deleting…</>) : (<><Trash2 /> Delete note</>)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {filtersActive && (
        <p className="mt-5 text-center text-[12px] text-muted-foreground">Search and filters run on this device after decryption. Nothing is sent to the server.</p>
      )}
    </div>
  );
}
