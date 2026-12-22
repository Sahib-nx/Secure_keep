"use client";

import * as React from "react";
import Link from "next/link";
import { KeyRound, RefreshCw, Search, UserRound, UsersRound, X } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { SharedDetailDialog } from "@/components/vault/shared-detail-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useCopy } from "@/hooks/use-copy";
import { getErrorMessage } from "@/lib/api";
import { avatarTone, hostnameFromUrl, monogram, relativeTime } from "@/lib/format";
import type { DecryptedSharedEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function SharedWithMePage() {
  const { sharedWithMe, loading, refreshAll, family } = useVault();
  const { copy } = useCopy();
  const [query, setQuery] = React.useState("");
  const [refreshing, setRefreshing] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sharedWithMe;
    return sharedWithMe.filter((e) =>
      [e.name, e.url, e.username, e.ownerName, ...e.tags].join(" ").toLowerCase().includes(q),
    );
  }, [sharedWithMe, query]);

  const selected = sharedWithMe.find((e) => e.shareId === selectedId) ?? null;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll(true);
      toast.success("Shared items refreshed");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not refresh."));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Family sharing"
        title="Shared With Me"
        description="Credentials your family has shared with you. View and copy them; only the owner can edit."
        actions={
          <Button variant="outline" onClick={() => void refresh()} disabled={refreshing || loading}>
            <RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-[150px] rounded-xl" />
          ))}
        </div>
      ) : sharedWithMe.length === 0 ? (
        <EmptyState
          icon={<UsersRound />}
          title="Nothing shared with you yet"
          description={
            family?.family
              ? "When a family member shares a credential with you, it appears here. Your own vault stays private."
              : "Sharing happens inside a family group. Create one or join with an invite link, then family members can share selected credentials with you."
          }
          action={
            <Button asChild variant="outline">
              <Link href="/app/family">{family?.family ? "View family members" : "Set up your family group"}</Link>
            </Button>
          }
        />
      ) : (
        <>
          {sharedWithMe.length > 3 && (
            <div className="relative mb-5">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search shared credentials"
                aria-label="Search shared credentials"
                className="h-12 pl-10 pr-10 text-[15px] md:h-11"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title="No shared items match"
              description="Try a shorter search term."
              action={<Button variant="outline" onClick={() => setQuery("")}>Clear search</Button>}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((entry) => (
                <SharedCard key={entry.shareId} entry={entry} onOpen={() => setSelectedId(entry.shareId)} />
              ))}
            </div>
          )}
        </>
      )}

      <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-border bg-card/60 px-4 py-3.5 text-[12.5px] leading-relaxed text-muted-foreground">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        Each shared item is decrypted on this device with a key envelope made for your account only. The server cannot
        read it. Copies you make stay in your control even if access is later revoked.
      </div>

      <SharedDetailDialog entry={selected} open={Boolean(selected)} onOpenChange={(open) => !open && setSelectedId(null)} />
    </div>
  );
}

function SharedCard({ entry, onOpen }: { entry: DecryptedSharedEntry; onOpen: () => void }) {
  const { copy } = useCopy();
  const subtitle = entry.username || hostnameFromUrl(entry.url) || "No username";
  return (
    <article className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-card transition-[border-color,box-shadow] hover:border-primary/25 hover:shadow-float">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 items-start gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`View shared credential ${entry.name}`}
      >
        <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[16px] font-semibold", avatarTone(entry.name + entry.entryId))}>
          {monogram(entry.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold leading-snug tracking-[-0.01em] text-foreground">{entry.name}</span>
          <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{subtitle}</span>
        </span>
      </button>
      <div className="mt-4 flex min-h-10 items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Badge variant="secondary" className="gap-1 px-2 py-0 text-[11px] font-normal">
            <UserRound className="h-2.5 w-2.5" /> {entry.ownerName}
          </Badge>
          <span className="shrink-0 text-[11px] text-muted-foreground">{relativeTime(entry.updatedAt)}</span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => void copy(entry.username, "Username copied")}
            disabled={!entry.username}
            title="Copy username"
            aria-label={`Copy username for ${entry.name}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
          >
            <UserRound className="h-[17px] w-[17px]" />
          </button>
          <button
            type="button"
            onClick={() => void copy(entry.password, "Password copied", { sensitive: true })}
            disabled={!entry.password}
            title="Copy password"
            aria-label={`Copy password for ${entry.name}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
          >
            <KeyRound className="h-[17px] w-[17px]" />
          </button>
        </div>
      </div>
    </article>
  );
}
