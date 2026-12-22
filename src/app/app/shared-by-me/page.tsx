"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound, RefreshCw, Send, Share2, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { ShareDialog } from "@/components/vault/share-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { getErrorMessage } from "@/lib/api";
import { avatarTone, hostnameFromUrl, initials, monogram, relativeTime } from "@/lib/format";
import type { DecryptedEntry, SharedByMeEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function SharedByMePage() {
  const router = useRouter();
  const { entries, sharedByMe, loading, refreshAll, family } = useVault();
  const [refreshing, setRefreshing] = React.useState(false);
  const [manageId, setManageId] = React.useState<string | null>(null);

  const rows = React.useMemo(() => {
    const entryMap = new Map(entries.map((e) => [e.id, e]));
    return sharedByMe
      .map((share) => ({ share, entry: entryMap.get(share.entryId) }))
      .filter((row): row is { share: SharedByMeEntry; entry: DecryptedEntry } => Boolean(row.entry))
      .sort((a, b) => {
        const at = Math.max(...a.share.shares.map((s) => new Date(s.sharedAt).getTime()));
        const bt = Math.max(...b.share.shares.map((s) => new Date(s.sharedAt).getTime()));
        return bt - at;
      });
  }, [entries, sharedByMe]);

  const manageEntry = entries.find((e) => e.id === manageId) ?? null;
  const totalShares = rows.reduce((sum, row) => sum + row.share.shares.length, 0);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll(true);
      toast.success("Sharing list refreshed");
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
        title="Shared By Me"
        description="See what you have shared and with whom. Changing recipients replaces the item key."
        actions={
          <Button variant="outline" onClick={() => void refresh()} disabled={refreshing || loading}>
            <RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh
          </Button>
        }
      />

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-[132px] rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Send />}
          title="You have not shared anything yet"
          description={
            family?.family
              ? "Open a credential in My Vault and choose Share. You pick each person and each item yourself. Nobody gets access to your whole vault."
              : "First create a family group and invite the person you want to share with. Then open any credential in your vault and choose Share."
          }
          action={
            <Button asChild>
              <Link href={family?.family ? "/app/vault" : "/app/family"}>
                {family?.family ? "Go to My Vault" : "Set up your family group"}
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <Badge variant="secondary">{rows.length} item{rows.length === 1 ? "" : "s"}</Badge>
            <Badge variant="secondary">{totalShares} active share{totalShares === 1 ? "" : "s"}</Badge>
            <span>Only shared items are listed. Your other credentials stay private.</span>
          </div>

          <div className="space-y-3">
            {rows.map(({ share, entry }) => (
              <article key={share.entryId} className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[16px] font-semibold", avatarTone(entry.name + entry.id))}>
                      {monogram(entry.name)}
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-foreground">{entry.name}</h2>
                      <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                        {entry.username || hostnameFromUrl(entry.url) || "No username"}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <Badge variant="success" className="px-2 py-0 text-[11px]">{share.shares.length} with access</Badge>
                      </div>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setManageId(entry.id)} className="self-start">
                    <Share2 /> Manage sharing
                  </Button>
                </div>

                <div className="mt-4 space-y-2 border-t border-border/70 pt-3.5">
                  {share.shares.map((recipient) => (
                    <div key={recipient.recipientId} className="flex items-center gap-3">
                      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", avatarTone(recipient.email))}>
                        {initials(recipient.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium text-foreground">{recipient.name}</p>
                        <p className="truncate text-[12px] text-muted-foreground">{recipient.email}</p>
                      </div>
                      <span className="shrink-0 text-[12px] text-muted-foreground">Shared {relativeTime(recipient.sharedAt)}</span>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-border bg-card/60 px-4 py-3.5 text-[12.5px] leading-relaxed text-muted-foreground">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        Removing someone replaces the item key and re-encrypts the credential for everyone who still has access.
        Anything the removed person already viewed or copied cannot be recalled.
      </div>

      <ShareDialog entry={manageEntry} open={Boolean(manageId && manageEntry)} onOpenChange={(open) => !open && setManageId(null)} />
    </div>
  );
}
