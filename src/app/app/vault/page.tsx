"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FolderOpen,
  FolderPlus,
  Inbox,
  KeyRound,
  Layers,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { CredentialCard } from "@/components/vault/credential-card";
import { CredentialDetailDialog } from "@/components/vault/credential-detail-dialog";
import { FolderFormDialog } from "@/components/vault/folder-form-dialog";
import { FolderIconView } from "@/components/vault/folder-icon";
import { MoveCredentialDialog } from "@/components/vault/move-credential-dialog";
import { ShareDialog } from "@/components/vault/share-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { getErrorMessage } from "@/lib/api";
import { countEntriesByFolder, resolveEntryFolderId } from "@/lib/folders";
import { hostnameFromUrl } from "@/lib/format";
import type { DecryptedEntry, DecryptedFolder } from "@/lib/types";
import { cn } from "@/lib/utils";

type SortKey = "updated" | "created" | "name-asc" | "name-desc";
const ALL = "all";
const UNCATEGORIZED = "uncategorized";

function matchesQuery(entry: DecryptedEntry, q: string, folderName: string): boolean {
  if (!q) return true;
  const haystack = [entry.name, entry.url, entry.username, folderName, entry.notes, ...entry.tags]
    .join(" ")
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

function QuickFolderTile({
  active,
  label,
  count,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active ? "border-primary/40 bg-primary/5" : "border-border bg-background/40 hover:border-primary/25",
      )}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-foreground">{label}</span>
        <span className="block text-[11.5px] text-muted-foreground">
          {count} credential{count === 1 ? "" : "s"}
        </span>
      </span>
    </button>
  );
}

export default function VaultPage() {
  const router = useRouter();
  const { entries, folders, loading, deleteEntry, createFolder, updateFolder, deleteFolder, family } = useVault();
  const [query, setQuery] = React.useState("");
  const [folderFilter, setFolderFilter] = React.useState<string>(ALL);
  const [tag, setTag] = React.useState("all");
  const [sort, setSort] = React.useState<SortKey>("updated");
  const [favoritesOnly, setFavoritesOnly] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [shareId, setShareId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<DecryptedEntry | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [moveTarget, setMoveTarget] = React.useState<DecryptedEntry | null>(null);

  const [folderDialog, setFolderDialog] = React.useState<{ mode: "create" | "rename"; folder?: DecryptedFolder } | null>(
    null,
  );
  const [folderDeleteTarget, setFolderDeleteTarget] = React.useState<DecryptedFolder | null>(null);
  const [folderDeleteBusy, setFolderDeleteBusy] = React.useState(false);
  const [folderDeleteError, setFolderDeleteError] = React.useState<string | null>(null);

  // If the selected folder was deleted in another tab, fall back to showing everything.
  React.useEffect(() => {
    if (folderFilter === ALL || folderFilter === UNCATEGORIZED) return;
    if (!folders.some((f) => f.id === folderFilter)) setFolderFilter(ALL);
  }, [folders, folderFilter]);

  const counts = React.useMemo(() => countEntriesByFolder(entries, folders), [entries, folders]);

  const tags = React.useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) for (const t of e.tags) set.add(t);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const filtered = React.useMemo(() => {
    const list = entries.filter((e) => {
      const resolvedFolderId = resolveEntryFolderId(e.folderId, folders);
      if (folderFilter === UNCATEGORIZED) {
        if (resolvedFolderId !== null) return false;
      } else if (folderFilter !== ALL && resolvedFolderId !== folderFilter) {
        return false;
      }
      if (favoritesOnly && !e.favorite) return false;
      if (tag !== "all" && !e.tags.includes(tag)) return false;
      const folderName = resolvedFolderId ? folders.find((f) => f.id === resolvedFolderId)?.name ?? "" : "";
      return matchesQuery(e, query.trim(), folderName);
    });
    return list.sort((a, b) => {
      if (sort === "name-asc") return a.name.localeCompare(b.name);
      if (sort === "name-desc") return b.name.localeCompare(a.name);
      if (sort === "created") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [entries, folders, folderFilter, favoritesOnly, tag, query, sort]);

  const selected = entries.find((e) => e.id === selectedId) ?? null;
  const shareEntry = entries.find((e) => e.id === shareId) ?? null;
  const activeFolder =
    folderFilter !== ALL && folderFilter !== UNCATEGORIZED
      ? folders.find((f) => f.id === folderFilter) ?? null
      : null;
  const activeFolderLabel = activeFolder ? activeFolder.name : folderFilter === UNCATEGORIZED ? "Uncategorized" : null;
  const filtersActive = Boolean(query.trim()) || folderFilter !== ALL || tag !== "all" || favoritesOnly;

  const clearFilters = () => {
    setQuery("");
    setFolderFilter(ALL);
    setTag("all");
    setFavoritesOnly(false);
  };

  const openEdit = (entry: DecryptedEntry) => {
    setSelectedId(null);
    router.push(`/app/vault/${entry.id}`);
  };

  const requestDelete = (entry: DecryptedEntry) => {
    setSelectedId(null);
    setDeleteError(null);
    setDeleteTarget(entry);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteEntry(deleteTarget.id);
      setDeleteTarget(null);
      if (shareId === deleteTarget.id) setShareId(null);
      toast.success("Credential deleted", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: `“${deleteTarget.name}” was removed from your vault. Sharing was revoked.`,
      });
    } catch (err) {
      setDeleteError(getErrorMessage(err, "Could not delete this credential. Please try again."));
    } finally {
      setDeleting(false);
    }
  };

  const submitFolder = async (name: string, icon: string) => {
    if (!folderDialog) return;
    if (folderDialog.mode === "create") {
      const created = await createFolder(name, icon);
      toast.success("Folder created", {
        description: `“${created.name}” is ready. Move credentials into it when you like.`,
      });
    } else if (folderDialog.folder) {
      await updateFolder(folderDialog.folder.id, name, icon);
      toast.success("Folder updated", { description: `Saved as “${name}”.` });
    }
  };

  const confirmFolderDelete = async () => {
    if (!folderDeleteTarget) return;
    const target = folderDeleteTarget;
    setFolderDeleteBusy(true);
    setFolderDeleteError(null);
    try {
      await deleteFolder(target.id);
      if (folderFilter === target.id) setFolderFilter(ALL);
      setFolderDeleteTarget(null);
      toast.success("Folder deleted", {
        description: `“${target.name}” was removed. Its credentials are still in your vault, now under Uncategorized.`,
      });
    } catch (err) {
      setFolderDeleteError(getErrorMessage(err, "Could not delete this folder. Please try again."));
    } finally {
      setFolderDeleteBusy(false);
    }
  };

  const folderDeleteCount = folderDeleteTarget ? counts.byFolder.get(folderDeleteTarget.id) ?? 0 : 0;

  return (
    <div>
      <PageHeader
        eyebrow="Vault"
        title="My Vault"
        description={
          entries.length > 0
            ? `${entries.length} credential${entries.length === 1 ? "" : "s"}, encrypted on this device before saving.`
            : "Your private, encrypted collection of logins. Only you can open it."
        }
        actions={
          <Button asChild>
            <Link href="/app/vault/new">
              <Plus /> Add credential
            </Link>
          </Button>
        }
      />

      {loading ? (
        <div className="space-y-5">
          <Skeleton className="h-11 w-full" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-[142px] rounded-xl" />
            ))}
          </div>
        </div>
      ) : (
        <>
          <section
            aria-label="Folders"
            className="mb-5 rounded-xl border border-border bg-card p-3.5 shadow-card sm:p-4"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                <FolderOpen className="h-4 w-4 text-primary" /> Folders
              </h2>
              <Button size="sm" variant="outline" onClick={() => setFolderDialog({ mode: "create" })}>
                <FolderPlus /> New folder
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              <QuickFolderTile
                active={folderFilter === ALL}
                label="All credentials"
                count={entries.length}
                icon={<Layers className="h-[18px] w-[18px]" />}
                onClick={() => setFolderFilter(ALL)}
              />
              <QuickFolderTile
                active={folderFilter === UNCATEGORIZED}
                label="Uncategorized"
                count={counts.uncategorized}
                icon={<Inbox className="h-[18px] w-[18px]" />}
                onClick={() => setFolderFilter(UNCATEGORIZED)}
              />

              {folders.map((folder) => {
                const active = folderFilter === folder.id;
                const count = counts.byFolder.get(folder.id) ?? 0;
                return (
                  <div
                    key={folder.id}
                    className={cn(
                      "relative rounded-xl border transition-colors",
                      active
                        ? "border-primary/40 bg-primary/5"
                        : "border-border bg-background/40 hover:border-primary/25",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setFolderFilter(folder.id)}
                      aria-pressed={active}
                      aria-label={`Open folder ${folder.name}`}
                      className="flex w-full items-center gap-2.5 rounded-xl p-2.5 pr-9 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">
                        <FolderIconView icon={folder.icon} className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-foreground">{folder.name}</span>
                        <span className="block text-[11.5px] text-muted-foreground">
                          {count} credential{count === 1 ? "" : "s"}
                        </span>
                      </span>
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          title="Folder actions"
                          aria-label={`Manage folder ${folder.name}`}
                          className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setFolderDialog({ mode: "rename", folder })}>
                          <Pencil /> Rename folder
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => {
                            setFolderDeleteError(null);
                            setFolderDeleteTarget(folder);
                          }}
                          className="text-destructive focus:text-destructive [&_svg]:text-destructive"
                        >
                          <Trash2 /> Delete folder
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                );
              })}
            </div>

            {folders.length === 0 && (
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                Create folders like Work, Banking, or Social Media to group your logins. Folder names are encrypted on
                this device, and credentials without a folder stay in Uncategorized.
              </p>
            )}
          </section>

          {entries.length === 0 ? (
            activeFolderLabel ? (
              <EmptyState
                icon={<FolderOpen />}
                title={folderFilter === UNCATEGORIZED ? "No uncategorized credentials" : `“${activeFolderLabel}” is empty`}
                description={
                  folderFilter === UNCATEGORIZED
                    ? "Add a credential first. New credentials without a folder appear here."
                    : "No credentials are in this folder yet. Add a credential and choose this folder in the form, or move one in later."
                }
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button asChild>
                      <Link href="/app/vault/new">
                        <Plus /> Add credential
                      </Link>
                    </Button>
                    <Button variant="outline" onClick={clearFilters}>
                      Show all
                    </Button>
                  </div>
                }
              />
            ) : (
              <EmptyState
                icon={<KeyRound />}
                title="Your vault is ready"
                description="Add your first login. It is encrypted on this device with AES-256-GCM before it is saved, so nobody else can read it."
                action={
                  <Button asChild>
                    <Link href="/app/vault/new">
                      <Plus /> Add your first credential
                    </Link>
                  </Button>
                }
              />
            )
          ) : (
            <>
              <div className="mb-5 space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search by name, username, website, folder, or tag"
                    aria-label="Search vault"
                    className="h-12 pl-10 pr-10 text-[15px] md:h-11"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                  <Select
                    value={folderFilter}
                    onChange={(e) => setFolderFilter(e.target.value)}
                    aria-label="Filter by folder"
                    className="sm:w-[170px]"
                  >
                    <option value={ALL}>All folders</option>
                    <option value={UNCATEGORIZED}>Uncategorized</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </Select>
                  <Select
                    value={tag}
                    onChange={(e) => setTag(e.target.value)}
                    aria-label="Filter by tag"
                    className="sm:w-[140px]"
                  >
                    <option value="all">All tags</option>
                    {tags.map((t) => (
                      <option key={t} value={t}>#{t}</option>
                    ))}
                  </Select>
                  <Select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                    aria-label="Sort credentials"
                    className="sm:w-[164px]"
                  >
                    <option value="updated">Recently updated</option>
                    <option value="created">Recently added</option>
                    <option value="name-asc">Name A–Z</option>
                    <option value="name-desc">Name Z–A</option>
                  </Select>
                  <button
                    type="button"
                    onClick={() => setFavoritesOnly((v) => !v)}
                    aria-pressed={favoritesOnly}
                    className={cn(
                      "inline-flex h-11 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-10",
                      favoritesOnly
                        ? "border-accent/40 bg-accent-soft text-accent"
                        : "border-input bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Star className={cn("h-4 w-4", favoritesOnly && "fill-accent")} /> Favorites
                  </button>
                  <span className="col-span-2 text-[12.5px] text-muted-foreground sm:ml-auto sm:text-right">
                    {activeFolderLabel ? `${activeFolderLabel} · ` : ""}
                    {filtered.length} of {entries.length} shown
                  </span>
                </div>
              </div>

              {filtered.length === 0 ? (
                activeFolderLabel && !query.trim() && tag === "all" && !favoritesOnly ? (
                  <EmptyState
                    icon={<FolderOpen />}
                    title={
                      folderFilter === UNCATEGORIZED
                        ? "No uncategorized credentials"
                        : `“${activeFolderLabel}” is empty`
                    }
                    description={
                      folderFilter === UNCATEGORIZED
                        ? "Every credential is in a folder. Open a folder above to see its contents."
                        : "Move a credential here from its “Move to folder” action, or edit the credential and pick this folder."
                    }
                    action={
                      <Button variant="outline" onClick={clearFilters}>
                        Show all credentials
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={<Search />}
                    title="No credentials match"
                    description="Try a different search, folder, or tag. Your filters only apply on this device."
                    action={
                      <Button variant="outline" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    }
                  />
                )
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filtered.map((entry) => (
                    <CredentialCard
                      key={entry.id}
                      entry={entry}
                      onOpen={(e) => setSelectedId(e.id)}
                      onEdit={openEdit}
                      onDelete={requestDelete}
                      onShare={(e) => setShareId(e.id)}
                      onMove={(e) => setMoveTarget(e)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      <CredentialDetailDialog
        entry={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelectedId(null)}
        onEdit={openEdit}
        onShare={(entry) => {
          setSelectedId(null);
          setShareId(entry.id);
        }}
        onDelete={requestDelete}
      />

      <ShareDialog
        entry={shareEntry}
        open={Boolean(shareId && shareEntry)}
        onOpenChange={(open) => !open && setShareId(null)}
      />

      <MoveCredentialDialog
        entry={moveTarget}
        open={Boolean(moveTarget)}
        onOpenChange={(open) => !open && setMoveTarget(null)}
      />

      <FolderFormDialog
        open={Boolean(folderDialog)}
        onOpenChange={(open) => !open && setFolderDialog(null)}
        mode={folderDialog?.mode ?? "create"}
        initialName={folderDialog?.folder?.name ?? ""}
        initialIcon={folderDialog?.folder?.icon ?? "folder"}
        takenNames={folders
          .filter((f) => f.id !== folderDialog?.folder?.id)
          .map((f) => f.name.toLowerCase())}
        onSubmit={submitFolder}
      />

      <Dialog
        open={Boolean(folderDeleteTarget)}
        onOpenChange={(open) => !open && !folderDeleteBusy && setFolderDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <Trash2 className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Delete folder?</DialogTitle>
            <DialogDescription>
              “{folderDeleteTarget?.name}” will be deleted.{" "}
              {folderDeleteCount === 0
                ? "It is empty."
                : `${folderDeleteCount} credential${folderDeleteCount === 1 ? "" : "s"} in it will be kept and moved to Uncategorized.`}{" "}
              No credentials are deleted.
            </DialogDescription>
          </DialogHeader>
          {folderDeleteError && (
            <div className="px-5 sm:px-6">
              <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">
                {folderDeleteError}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFolderDeleteTarget(null)} disabled={folderDeleteBusy}>
              Keep folder
            </Button>
            <Button variant="destructive" onClick={() => void confirmFolderDelete()} disabled={folderDeleteBusy}>
              {folderDeleteBusy ? (
                <>
                  <Loader2 className="animate-spin" /> Deleting…
                </>
              ) : (
                <>
                  <Trash2 /> Delete folder
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && !deleting && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <Trash2 className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Delete credential?</DialogTitle>
            <DialogDescription>
              “{deleteTarget?.name}” will be removed from your vault. Anyone you shared it with loses access, and this
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <div className="px-5 sm:px-6">
              <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">
                {deleteError}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Keep it
            </Button>
            <Button variant="destructive" onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? (
                <>
                  <Loader2 className="animate-spin" /> Deleting…
                </>
              ) : (
                <>
                  <Trash2 /> Delete credential
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
