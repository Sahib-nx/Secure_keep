"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2, TriangleAlert, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { Button } from "@/components/ui/button";
import { apiFetch, getErrorMessage } from "@/lib/api";

type State =
  | { status: "working" }
  | { status: "success"; familyName: string }
  | { status: "error"; message: string };

export default function JoinFamilyPage() {
  const { refreshAll } = useVault();
  const [state, setState] = React.useState<State>({ status: "working" });
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const token = new URLSearchParams(window.location.search).get("token");
      if (!token) {
        setState({ status: "error", message: "This invite link is missing its token." });
        return;
      }
      try {
        const res = await apiFetch<{ familyId: string; familyName: string }>("/api/family/join", {
          method: "POST",
          body: { token },
        });
        await refreshAll(true);
        toast.success(`You joined ${res.familyName}`, {
          icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        });
        setState({ status: "success", familyName: res.familyName });
      } catch (err) {
        setState({ status: "error", message: getErrorMessage(err, "This invitation could not be used.") });
      }
    })();
  }, [refreshAll]);

  return (
    <div className="mx-auto max-w-lg">
      <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-card sm:p-8">
        {state.status === "working" && (
          <>
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-primary" />
            <h1 className="mt-5 font-serif text-[30px] leading-tight tracking-[-0.02em]">Joining the family group…</h1>
            <p className="mt-2 text-sm text-muted-foreground">Checking your invitation. This takes a moment.</p>
          </>
        )}

        {state.status === "success" && (
          <>
            <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-success-soft text-success">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <h1 className="mt-4 font-serif text-[32px] leading-tight tracking-[-0.02em]">
              Welcome to {state.familyName}.
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
              You are now a member. Your own vault is unchanged and private. Family members can share selected
              credentials with you, and you can share yours with them.
            </p>
            <Button asChild size="lg" className="mt-6 w-full">
              <Link href="/app/family">
                <UsersRound /> Open Family Members <ArrowRight />
              </Link>
            </Button>
          </>
        )}

        {state.status === "error" && (
          <>
            <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
              <TriangleAlert className="h-7 w-7" />
            </span>
            <h1 className="mt-4 font-serif text-[32px] leading-tight tracking-[-0.02em]">Invitation not used.</h1>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{state.message}</p>
            <div className="mt-6 flex flex-col gap-2.5">
              <Button asChild size="lg" className="w-full">
                <Link href="/app/family">Go to Family Members</Link>
              </Button>
              <Button asChild variant="outline" className="w-full">
                <Link href="/app">Back to dashboard</Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
