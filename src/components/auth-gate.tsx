"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/app-shell";
import { UnlockScreen } from "@/components/unlock-screen";
import { VaultProvider } from "@/components/vault-provider";
import { LogoMark } from "@/components/brand/logo";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (status !== "anonymous") return;
    const next = `${window.location.pathname}${window.location.search}`;
    const target = next && next !== "/app" ? `/login?next=${encodeURIComponent(next)}` : "/login";
    router.replace(target);
  }, [status, router]);

  if (status === "loading" || status === "anonymous") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background">
        <LogoMark className="h-10 w-10 animate-pulse" />
        <p className="text-sm text-muted-foreground">
          {status === "loading" ? "Opening your vault…" : "Redirecting to sign in…"}
        </p>
      </div>
    );
  }

  if (status === "locked") return <UnlockScreen />;

  return (
    <VaultProvider>
      <AppShell>{children}</AppShell>
    </VaultProvider>
  );
}
