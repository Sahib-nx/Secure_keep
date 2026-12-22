"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckCircle2, Copy as CopyIcon, Download, Loader2, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { PasswordStrength } from "@/components/password-strength";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label, FieldError, FieldHint } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useCopy } from "@/hooks/use-copy";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api";
import { wrapRecoveryBundle, createKeyringMaterial } from "@/lib/crypto/keyring";
import { derivePasswordKeys, generateKdfParams } from "@/lib/crypto/kdf";
import { generateRecoveryCode, recoveryKekFor, recoveryVerifierFor } from "@/lib/crypto/recovery";
import { clientRegisterSchema, flattenZodError } from "@/lib/validation";

type Phase = "form" | "recovery" | "verify";
type FieldErrors = Partial<Record<"name" | "email" | "password" | "confirmPassword", string>>;

export function RegisterForm() {
  const { copy } = useCopy();
  const [phase, setPhase] = React.useState<Phase>("form");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [busyLabel, setBusyLabel] = React.useState("");
  const [recoveryCode, setRecoveryCode] = React.useState("");
  const [savedConfirmed, setSavedConfirmed] = React.useState(false);
  const [verificationUrl, setVerificationUrl] = React.useState<string | null>(null);
  const [emailSent, setEmailSent] = React.useState(false);
  const [mailFailed, setMailFailed] = React.useState(false);

  const updateField = (field: keyof FieldErrors, value: string) => {
    setErrors((prev) => ({ ...prev, [field]: undefined }));
    setFormError(null);
    if (field === "name") setName(value);
    if (field === "email") setEmail(value);
    if (field === "password") setPassword(value);
    if (field === "confirmPassword") setConfirmPassword(value);
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = clientRegisterSchema.safeParse({ name, email, password, confirmPassword });
    if (!parsed.success) {
      const flat = flattenZodError(parsed.error);
      setErrors({
        name: flat.name,
        email: flat.email,
        password: flat.password,
        confirmPassword: flat.confirmPassword,
      });
      return;
    }

    setBusy(true);
    setErrors({});
    try {
      setBusyLabel("Deriving your encryption keys…");
      const kdf = generateKdfParams();
      const { authSecret, kek } = await derivePasswordKeys(parsed.data.password, kdf);
      const material = await createKeyringMaterial(kek);

      const code = generateRecoveryCode();
      const recoveryKek = await recoveryKekFor(code);
      const wrappedRecoveryBundle = await wrapRecoveryBundle(material.recoveryBundle, recoveryKek);
      const recoveryVerifier = await recoveryVerifierFor(code);

      setBusyLabel("Creating your account…");
      let inlineUrl: string | null = null;
      let sent = false;
      let failed = false;
      try {
        const res = await apiFetch<{ ok: boolean; emailSent: boolean; verificationUrl?: string }>("/api/auth/register", {
          method: "POST",
          body: {
            name: parsed.data.name,
            email: parsed.data.email,
            authSecret,
            kdf,
            publicKeyJwk: material.publicKeyJwk,
            wrappedVaultKey: material.envelopes.vault,
            wrappedIdentityKey: material.envelopes.identity,
            wrappedRecoveryBundle,
            recoveryVerifier,
          },
        });
        inlineUrl = res.verificationUrl ?? null;
        sent = res.emailSent;
      } catch (err) {
        if (err instanceof ApiClientError && err.code === "MAIL_FAILED") {
          failed = true;
        } else {
          if (err instanceof ApiClientError && err.code === "EMAIL_TAKEN") {
            setErrors({ email: "An account with this email already exists. Try signing in." });
          }
          throw err;
        }
      }

      try {
        sessionStorage.setItem("hearth.pendingEmail", parsed.data.email);
      } catch {
        // Optional convenience only.
      }
      setRecoveryCode(code);
      setVerificationUrl(inlineUrl);
      setEmailSent(sent);
      setMailFailed(failed);
      setPhase("recovery");
    } catch (err) {
      setFormError(getErrorMessage(err, "We could not create your account. Please try again."));
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  };

  const downloadKit = () => {
    const text = [
      "SECURE KEEP RECOVERY KIT",
      "========================",
      "",
      `Account: ${email}`,
      `Recovery code: ${recoveryCode}`,
      "",
      "Keep this file offline, somewhere only you can reach it.",
      "This code can reset your password and unlock your vault.",
      "Secure Keep cannot recover your vault without your password or this code.",
      "Anyone with this code can access your account. Do not email or text it.",
      "",
      "After signing in, you can replace this code in Account settings → Recovery kit.",
      "",
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "secure-keep-recovery-kit.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("Recovery kit downloaded", { description: "Store it offline in a safe place." });
  };

  if (phase === "recovery") {
    return (
      <div>
        <div className="mb-6">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-success-soft text-success">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <h1 className="mt-4 font-serif text-[32px] leading-[1.08] tracking-[-0.025em] text-foreground sm:text-[36px]">
            Save your recovery kit.
          </h1>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-muted-foreground">
            This code is the only other way to unlock your vault if you forget your password. We will show it once.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Recovery code</p>
          <p className="mt-2 break-words font-mono text-[17px] font-medium leading-[1.9] tracking-[0.08em] text-foreground sm:text-[19px]">
            {recoveryCode}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => void copy(recoveryCode, "Recovery code copied", { sensitive: true })}
            >
              <CopyIcon /> Copy code
            </Button>
            <Button type="button" variant="outline" className="flex-1" onClick={downloadKit}>
              <Download /> Download kit
            </Button>
          </div>
          <div className="mt-4 rounded-xl bg-warning-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-warning">
            Store it offline, not in your email or messages. Anyone with this code can reset your password. If you
            lose both your password and this code, your encrypted vault cannot be recovered by anyone, including us.
          </div>
          <label htmlFor="saved-code" className="mt-5 flex cursor-pointer items-start gap-3">
            <Checkbox
              id="saved-code"
              checked={savedConfirmed}
              onCheckedChange={(v) => setSavedConfirmed(v === true)}
              className="mt-0.5"
            />
            <span className="text-sm leading-snug text-foreground">
              I saved my recovery code somewhere safe. I understand Secure Keep cannot recover it for me.
            </span>
          </label>
          <Button
            type="button"
            size="lg"
            className="mt-5 w-full"
            disabled={!savedConfirmed}
            onClick={() => setPhase("verify")}
          >
            Continue <ArrowRight />
          </Button>
        </div>
      </div>
    );
  }

  if (phase === "verify") {
    return (
      <div>
        <div className="mb-6">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {verificationUrl ? <CheckCircle2 className="h-5 w-5" /> : <Mail className="h-5 w-5" />}
          </span>
          <h1 className="mt-4 font-serif text-[32px] leading-[1.08] tracking-[-0.025em] text-foreground sm:text-[36px]">
            {emailSent ? "Check your inbox." : mailFailed ? "One more step." : "Verify your email."}
          </h1>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-muted-foreground">
            {emailSent
              ? `We sent a verification link to ${email}. It expires in 24 hours.`
              : mailFailed
                ? "Your account and keys are ready, but the verification email could not be sent. Sign in and choose Resend verification."
                : `Confirm ${email} to finish setting up your account.`}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6">
          {verificationUrl && (
            <div className="mb-4 rounded-xl border border-border bg-muted/60 p-4">
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                Email delivery is in local link mode, so your verification link appears here instead of an inbox.
              </p>
              <Button asChild className="mt-3 w-full">
                <a href={verificationUrl}>
                  Open verification link <ArrowRight />
                </a>
              </Button>
            </div>
          )}
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            After your email is verified, sign in with your email and password. Then add a passkey in Security Center
            so you can sign in next time with your fingerprint, face recognition, or screen lock.
          </p>
          <Button asChild variant={verificationUrl ? "outline" : "default"} className="mt-4 w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">Create your account</p>
        <h1 className="mt-2.5 font-serif text-[34px] leading-[1.06] tracking-[-0.025em] text-foreground sm:text-[40px]">
          Your private vault starts here.
        </h1>
        <p className="mt-3 text-[14.5px] leading-relaxed text-muted-foreground">
          Four fields, one minute. Your password becomes an encryption key on this device.
        </p>
      </div>

      {formError && (
        <div role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm leading-relaxed text-foreground">
          {formError}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="Maya Chen"
            value={name}
            onChange={(e) => updateField("name", e.target.value)}
            aria-invalid={Boolean(errors.name)}
            disabled={busy}
          />
          <FieldError>{errors.name}</FieldError>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => updateField("email", e.target.value)}
            aria-invalid={Boolean(errors.email)}
            disabled={busy}
          />
          <FieldError>{errors.email}</FieldError>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="new-password"
            placeholder="At least 10 characters"
            value={password}
            onChange={(e) => updateField("password", e.target.value)}
            aria-invalid={Boolean(errors.password)}
            disabled={busy}
          />
          {password ? (
            <PasswordStrength password={password} />
          ) : (
            <FieldHint>Use at least 10 characters. A long phrase is stronger than a short puzzle.</FieldHint>
          )}
          <FieldError>{errors.password}</FieldError>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <PasswordInput
            id="confirmPassword"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Type it again"
            value={confirmPassword}
            onChange={(e) => updateField("confirmPassword", e.target.value)}
            aria-invalid={Boolean(errors.confirmPassword)}
            disabled={busy}
          />
          <FieldError>{errors.confirmPassword}</FieldError>
        </div>

        <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
          {busy ? (
            <>
              <Loader2 className="animate-spin" /> {busyLabel || "Working…"}
            </>
          ) : (
            <>
              Create my private vault <ArrowRight />
            </>
          )}
        </Button>
      </form>

      <p className="mt-4 flex items-start gap-2 text-[12.5px] leading-relaxed text-muted-foreground">
        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
        Your password never leaves this device. We store only encrypted key envelopes and a hash of a separate
        authentication value.
      </p>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
