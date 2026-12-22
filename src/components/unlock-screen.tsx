"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/label";
import { getErrorMessage } from "@/lib/api";
import { avatarTone, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export function UnlockScreen() {
  const { user, unlock, logout } = useAuth();
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await unlock(password);
      setPassword("");
      toast.success("Vault unlocked");
    } catch (err) {
      setError(getErrorMessage(err, "Could not unlock your vault."));
    } finally {
      setBusy(false);
    }
  };

  const onSignOut = async () => {
    setSigningOut(true);
    await logout();
    toast.success("Signed out");
    router.replace("/login");
  };

  return (
    <div className="relative flex min-h-dvh flex-col bg-background">
      <header className="flex items-center justify-between px-5 py-5 sm:px-8">
        <Logo href="/" />
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-center justify-center px-5 pb-16">
        <div className="w-full max-w-[400px] animate-fade-up">
          <div className="mb-6 flex flex-col items-center text-center">
            <div
              className={cn(
                "flex h-16 w-16 items-center justify-center rounded-2xl text-lg font-semibold",
                avatarTone(user?.email ?? "hearth"),
              )}
            >
              {initials(user?.name ?? "H")}
            </div>
            <h1 className="mt-4 font-serif text-[30px] leading-tight tracking-[-0.02em] text-foreground">
              Welcome back{user?.name ? `, ${user.name.split(" ")[0]}` : ""}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{user?.email}</p>
          </div>
          <form
            onSubmit={onSubmit}
            className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6"
            noValidate
          >
            <div className="space-y-2">
              <Label htmlFor="unlock-password">Password</Label>
              <Input
                id="unlock-password"
                name="password"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(error)}
                placeholder="Enter your account password"
                className="h-12 text-base md:h-12"
              />
              <FieldError>{error}</FieldError>
            </div>
            <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="animate-spin" /> Unlocking…
                </>
              ) : (
                <>
                  Unlock vault <ArrowRight />
                </>
              )}
            </Button>
            <p className="mt-3 text-center text-[12.5px] leading-relaxed text-muted-foreground">
              Your password turns into a key on this device. It is never sent to the server. On a new device, enter your
              password once to unlock the vault. After that you can add a passkey for this device.
            </p>
          </form>
          <button
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
            className="mx-auto mt-5 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
          >
            {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            Sign out of this device
          </button>
        </div>
      </main>
    </div>
  );
}
