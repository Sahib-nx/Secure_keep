"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Fingerprint, Loader2, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { fetchKdfForEmail, useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api";
import { derivePasswordKeys } from "@/lib/crypto/kdf";
import {
  passkeyErrorMessage,
  signInWithPasskey,
  supportsPasskeys,
  unlockPasskeyBundle,
} from "@/lib/passkeys";
import type { LoginResponse, WrappedKey } from "@/lib/types";
import { emailSchema } from "@/lib/validation";

function safeNext(): string {
  if (typeof window === "undefined") return "/app";
  const raw = new URLSearchParams(window.location.search).get("next");
  if (raw && raw.startsWith("/app") && !raw.startsWith("//") && !raw.includes("\\")) return raw;
  return "/app";
}

export function LoginForm() {
  const { status, establishSession, establishPasskeySession } = useAuth();
  const router = useRouter();
  const kekRef = React.useRef<CryptoKey | null>(null);
  const passkeyPendingRef = React.useRef<{ credentialId: string; wrappedBundle: WrappedKey | null } | null>(null);
  const [phase, setPhase] = React.useState<"credentials" | "mfa">("credentials");
  const [passkeyMfa, setPasskeyMfa] = React.useState(false);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [challengeToken, setChallengeToken] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [resendUrl, setResendUrl] = React.useState<string | null>(null);
  const [resendMessage, setResendMessage] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [busyLabel, setBusyLabel] = React.useState("");
  const [passkeyBusy, setPasskeyBusy] = React.useState(false);

  React.useEffect(() => {
    if (status === "unlocked") {
      router.replace(safeNext());
      return;
    }
    try {
      const pending = sessionStorage.getItem("hearth.pendingEmail");
      if (pending) setEmail(pending);
    } catch {
      // Ignore storage restrictions.
    }
  }, [status, router]);

  const onCredentials = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setNeedsVerification(false);
    setResendMessage(null);
    setResendUrl(null);
    const nextErrors: { email?: string; password?: string } = {};
    if (!emailSchema.safeParse(email).success) nextErrors.email = "Enter a valid email address.";
    if (!password) nextErrors.password = "Enter your password.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      setBusyLabel("Deriving your keys…");
      const kdf = await fetchKdfForEmail(email);
      const { authSecret, kek } = await derivePasswordKeys(password, kdf);
      setBusyLabel("Signing in…");
      const data = await apiFetch<LoginResponse>("/api/auth/login", {
        method: "POST",
        body: { email, authSecret },
      });
      if (data.mfaRequired) {
        kekRef.current = kek;
        setChallengeToken(data.challengeToken);
        setCode("");
        setPassword("");
        setPhase("mfa");
        return;
      }
      await establishSession(data, kek);
      try {
        sessionStorage.removeItem("hearth.pendingEmail");
      } catch {
        // Ignore.
      }
      toast.success("Welcome back");
      router.replace(safeNext());
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "EMAIL_NOT_VERIFIED") {
        setNeedsVerification(true);
        setFormError(err.message);
      } else {
        setFormError(getErrorMessage(err, "We could not sign you in. Please try again."));
      }
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  };

  const onPasskey = async () => {
    setFormError(null);
    setNeedsVerification(false);
    if (!supportsPasskeys()) {
      setFormError("Passkeys are not available in this browser. Use your email and password instead.");
      return;
    }
    setPasskeyBusy(true);
    try {
      const result = await signInWithPasskey();
      if (result.mfaRequired) {
        passkeyPendingRef.current = {
          credentialId: result.credentialId,
          wrappedBundle: result.wrappedBundle,
        };
        setChallengeToken(result.challengeToken);
        setPasskeyMfa(true);
        setCode("");
        setFormError(null);
        setPhase("mfa");
        return;
      }
      establishPasskeySession(result.data, result.keyring);
      try {
        sessionStorage.removeItem("hearth.pendingEmail");
      } catch {
        // Ignore.
      }
      toast.success("Welcome back", {
        description: result.keyring
          ? undefined
          : "Enter your password once on this device to unlock your vault.",
      });
      router.replace(safeNext());
    } catch (err) {
      setFormError(passkeyErrorMessage(err));
    } finally {
      setPasskeyBusy(false);
    }
  };

  const onResend = async () => {
    setResending(true);
    setResendMessage(null);
    setResendUrl(null);
    try {
      const res = await apiFetch<{ ok: boolean; emailSent: boolean; verificationUrl?: string }>(
        "/api/auth/resend-verification",
        { method: "POST", body: { email } },
      );
      setResendUrl(res.verificationUrl ?? null);
      setResendMessage(
        res.verificationUrl
          ? "A new verification link is ready below."
          : "If this account still needs verification, a new link is on its way. Check your inbox.",
      );
    } catch (err) {
      setResendMessage(getErrorMessage(err, "Could not resend the email. Try again shortly."));
    } finally {
      setResending(false);
    }
  };

  const onMfa = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const pendingPasskey = passkeyPendingRef.current;
    if (!challengeToken || (!kekRef.current && !pendingPasskey)) {
      setPhase("credentials");
      return;
    }
    if (!code.trim()) {
      setFormError("Enter the code from your authenticator app or a backup code.");
      return;
    }
    setBusy(true);
    setBusyLabel("Checking your code…");
    try {
      const data = await apiFetch<LoginResponse>("/api/auth/mfa", {
        method: "POST",
        body: { challengeToken, code: code.trim() },
      });
      if (data.mfaRequired) throw new Error("Unexpected verification response.");
      if (pendingPasskey) {
        // Passkey sign-in with MFA: unlock the vault only after the second factor passes.
        let keyring = null;
        if (pendingPasskey.wrappedBundle) {
          keyring = await unlockPasskeyBundle(pendingPasskey.credentialId, pendingPasskey.wrappedBundle);
        }
        establishPasskeySession(data, keyring);
        passkeyPendingRef.current = null;
      } else if (kekRef.current) {
        await establishSession(data, kekRef.current);
        kekRef.current = null;
      }
      setPasskeyMfa(false);
      toast.success("Welcome back");
      router.replace(safeNext());
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "MFA_EXPIRED") {
        kekRef.current = null;
        passkeyPendingRef.current = null;
        setPasskeyMfa(false);
        setChallengeToken(null);
        setCode("");
        setPhase("credentials");
        setFormError("That verification session expired. Sign in again.");
      } else {
        setFormError(getErrorMessage(err, "That code did not work. Try again."));
      }
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  };

  const resetToCredentials = () => {
    kekRef.current = null;
    passkeyPendingRef.current = null;
    setPasskeyMfa(false);
    setChallengeToken(null);
    setCode("");
    setFormError(null);
    setPhase("credentials");
  };

  if (status === "unlocked") {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Opening your vault…</p>
      </div>
    );
  }

  if (phase === "mfa") {
    return (
      <div>
        <div className="mb-6">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <h1 className="mt-4 font-serif text-[32px] leading-[1.08] tracking-[-0.025em] text-foreground sm:text-[36px]">
            Two-factor check.
          </h1>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-muted-foreground">
            {passkeyMfa ? (
              <>
                Your passkey was accepted. Two-factor authentication is on for this account. Enter the 6-digit code
                from your authenticator app, or use one of your backup codes.
              </>
            ) : (
              <>
                Enter the 6-digit code from your authenticator app for{" "}
                <span className="font-medium text-foreground">{email}</span>, or use one of your backup codes.
              </>
            )}
          </p>
        </div>
        {formError && (
          <div role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm leading-relaxed text-foreground">
            {formError}
          </div>
        )}
        <form onSubmit={onMfa} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="mfa-code">Authentication code</Label>
            <Input
              id="mfa-code"
              name="code"
              inputMode="text"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="123456 or ABCD-EFGH-IJKL"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoFocus
              disabled={busy}
              className="h-12 text-center font-mono text-[18px] tracking-[0.18em] md:h-12"
            />
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? (
              <>
                <Loader2 className="animate-spin" /> {busyLabel || "Checking…"}
              </>
            ) : (
              <>
                Verify and open vault <ArrowRight />
              </>
            )}
          </Button>
        </form>
        <button
          type="button"
          onClick={resetToCredentials}
          className="mx-auto mt-5 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Use a different account
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">Welcome back</p>
        <h1 className="mt-2.5 font-serif text-[34px] leading-[1.06] tracking-[-0.025em] text-foreground sm:text-[40px]">
          Unlock your vault.
        </h1>
        <p className="mt-3 text-[14.5px] leading-relaxed text-muted-foreground">
          Use your passkey for a fast, simple sign-in. Or sign in with your email and password.
        </p>
      </div>

      {formError && (
        <div role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm leading-relaxed text-foreground">
          <p>{formError}</p>
          {needsVerification && (
            <div className="mt-2.5">
              <Button type="button" variant="outline" size="sm" onClick={onResend} disabled={resending}>
                {resending ? <Loader2 className="animate-spin" /> : <Mail />}
                {resending ? "Sending…" : "Resend verification email"}
              </Button>
              {resendMessage && <p className="mt-2.5 text-[13px] text-muted-foreground">{resendMessage}</p>}
              {resendUrl && (
                <Button asChild size="sm" className="mt-2.5">
                  <a href={resendUrl}>Open verification link</a>
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <Button
        type="button"
        size="lg"
        className="w-full"
        onClick={() => void onPasskey()}
        disabled={busy || passkeyBusy}
      >
        {passkeyBusy ? (
          <>
            <Loader2 className="animate-spin" /> Waiting for your device…
          </>
        ) : (
          <>
            <Fingerprint /> Sign in with a passkey
          </>
        )}
      </Button>
      <p className="mt-2.5 text-center text-[12.5px] leading-relaxed text-muted-foreground">
        Use your device&apos;s fingerprint, face recognition, screen lock, or another passkey method. To use this
        laptop&apos;s fingerprint or screen lock, the passkey must be saved on this laptop. A passkey saved on your
        phone asks you to use your phone.
      </p>

      <div className="my-5 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        <span className="text-[11.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
          or use email and password
        </span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={onCredentials} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="login-email">Email address</Label>
          <Input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors((p) => ({ ...p, email: undefined }));
            }}
            aria-invalid={Boolean(errors.email)}
            disabled={busy}
          />
          <FieldError>{errors.email}</FieldError>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Password</Label>
            <Link href="/recover" className="text-[12.5px] font-medium text-primary underline-offset-4 hover:underline">
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            placeholder="Your account password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setErrors((p) => ({ ...p, password: undefined }));
            }}
            aria-invalid={Boolean(errors.password)}
            disabled={busy}
          />
          <FieldError>{errors.password}</FieldError>
        </div>

        <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy || passkeyBusy}>
          {busy ? (
            <>
              <Loader2 className="animate-spin" /> {busyLabel || "Unlocking…"}
            </>
          ) : (
            <>
              Unlock my vault <ArrowRight />
            </>
          )}
        </Button>
      </form>

      <p className="mt-5 rounded-xl border border-border bg-card/60 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
        Forgot your password? Use your recovery kit on the{" "}
        <Link href="/recover" className="font-medium text-primary underline-offset-4 hover:underline">
          account recovery page
        </Link>
        . Without the password or the recovery code, the vault cannot be opened.
      </p>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        New to Secure Keep?{" "}
        <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
