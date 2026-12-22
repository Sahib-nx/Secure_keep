"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch, getErrorMessage } from "@/lib/api";

type State = { status: "verifying" } | { status: "success"; email: string } | { status: "error"; message: string };

export function VerifyEmailClient() {
  const [state, setState] = React.useState<State>({ status: "verifying" });
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const token = new URLSearchParams(window.location.search).get("token");
      if (!token) {
        setState({ status: "error", message: "This link is missing its verification token." });
        return;
      }
      try {
        const res = await apiFetch<{ ok: boolean; email: string }>("/api/auth/verify-email", {
          method: "POST",
          body: { token },
        });
        setState({ status: "success", email: res.email });
      } catch (err) {
        setState({ status: "error", message: getErrorMessage(err, "This verification link is invalid or has expired.") });
      }
    })();
  }, []);

  if (state.status === "verifying") {
    return (
      <div className="flex flex-col items-center py-12 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
        <h1 className="mt-5 font-serif text-[30px] leading-tight tracking-[-0.02em]">Verifying your email…</h1>
        <p className="mt-2 text-sm text-muted-foreground">This only takes a moment.</p>
      </div>
    );
  }

  if (state.status === "success") {
    return (
      <div className="text-center">
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-success-soft text-success">
          <CheckCircle2 className="h-7 w-7" />
        </span>
        <h1 className="mt-5 font-serif text-[34px] leading-[1.08] tracking-[-0.025em] sm:text-[38px]">Email verified.</h1>
        <p className="mx-auto mt-3 max-w-sm text-[14.5px] leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">{state.email}</span> is confirmed. Sign in to unlock your vault
          and add your first credential.
        </p>
        <Button asChild size="lg" className="mt-6 w-full">
          <Link href="/login">
            Continue to sign in <ArrowRight />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="text-center">
      <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <TriangleAlert className="h-7 w-7" />
      </span>
      <h1 className="mt-5 font-serif text-[34px] leading-[1.08] tracking-[-0.025em] sm:text-[38px]">
        This link did not work.
      </h1>
      <p className="mx-auto mt-3 max-w-sm text-[14.5px] leading-relaxed text-muted-foreground">{state.message}</p>
      <div className="mt-6 space-y-2.5">
        <Button asChild size="lg" className="w-full">
          <Link href="/login">Go to sign in</Link>
        </Button>
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          On the sign-in page, enter your email and choose <span className="font-medium text-foreground">Resend verification email</span>{" "}
          to get a fresh link.
        </p>
      </div>
    </div>
  );
}
