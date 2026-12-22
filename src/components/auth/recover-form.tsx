"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Copy as CopyIcon, Download, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { PasswordStrength } from "@/components/password-strength";
import { useCopy } from "@/hooks/use-copy";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label, FieldError, FieldHint } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { buildRecoveryBundle, rewrapKeyring, unwrapRecoveryBundle, wrapRecoveryBundle } from "@/lib/crypto/keyring";
import { derivePasswordKeys, generateKdfParams } from "@/lib/crypto/kdf";
import {
  generateRecoveryCode,
  isValidRecoveryCode,
  normalizeRecoveryCode,
  recoveryKekFor,
  recoveryVerifierFor,
} from "@/lib/crypto/recovery";
import type { WrappedKey } from "@/lib/types";
import { clientRecoverSchema, flattenZodError } from "@/lib/validation";

type FieldErrors = Partial<Record<"email" | "recoveryCode" | "newPassword" | "confirmPassword", string>>;

export function RecoverForm() {
  const { copy } = useCopy();
  const [email, setEmail] = React.useState("");
  const [recoveryCode, setRecoveryCode] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [busyLabel, setBusyLabel] = React.useState("");
  const [done, setDone] = React.useState(false);
  const [newRecoveryCode, setNewRecoveryCode] = React.useState("");
  const [savedNew, setSavedNew] = React.useState(false);

  const update = (field: keyof FieldErrors, value: string) => {
    setErrors((p) => ({ ...p, [field]: undefined }));
    setFormError(null);
    if (field === "email") setEmail(value);
    if (field === "recoveryCode") setRecoveryCode(value);
    if (field === "newPassword") setNewPassword(value);
    if (field === "confirmPassword") setConfirmPassword(value);
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = clientRecoverSchema.safeParse({ email, recoveryCode, newPassword, confirmPassword });
    if (!parsed.success) {
      const flat = flattenZodError(parsed.error);
      setErrors({
        email: flat.email,
        recoveryCode: flat.recoveryCode,
        newPassword: flat.newPassword,
        confirmPassword: flat.confirmPassword,
      });
      return;
    }
    if (!isValidRecoveryCode(parsed.data.recoveryCode)) {
      setErrors({ recoveryCode: "Check the code. It has 8 groups of 6 characters." });
      return;
    }

    setBusy(true);
    try {
      setBusyLabel("Checking your recovery code…");
      const envRes = await apiFetch<{ wrappedRecoveryBundle: WrappedKey }>(
        `/api/auth/recovery?email=${encodeURIComponent(parsed.data.email)}`,
      );
      const normalizedCode = normalizeRecoveryCode(parsed.data.recoveryCode);
      let keyring;
      try {
        const recoveryKek = await recoveryKekFor(normalizedCode);
        ({ keyring } = await unwrapRecoveryBundle(envRes.wrappedRecoveryBundle, recoveryKek));
      } catch {
        throw new Error("That recovery code could not unlock this account. Check the email and the code.");
      }

      setBusyLabel("Creating your new key…");
      const newKdf = generateKdfParams();
      const { authSecret: newAuthSecret, kek: newKek } = await derivePasswordKeys(parsed.data.newPassword, newKdf);
      const envelopes = await rewrapKeyring(newKek, keyring);
      const recoveryVerifier = await recoveryVerifierFor(normalizedCode);

      // Rotate the recovery code. The same vault key bundle is wrapped with a fresh code.
      setBusyLabel("Making a new recovery code…");
      const rotatedCode = generateRecoveryCode();
      const rotatedKek = await recoveryKekFor(rotatedCode);
      const wrappedRecoveryBundle = await wrapRecoveryBundle(await buildRecoveryBundle(keyring), rotatedKek);
      const newRecoveryVerifier = await recoveryVerifierFor(rotatedCode);

      setBusyLabel("Resetting your password…");
      await apiFetch("/api/auth/recover", {
        method: "POST",
        body: {
          email: parsed.data.email,
          recoveryVerifier,
          newAuthSecret,
          newKdf,
          wrappedVaultKey: envelopes.vault,
          wrappedIdentityKey: envelopes.identity,
          newRecoveryVerifier,
          wrappedRecoveryBundle,
        },
      });
      setNewRecoveryCode(rotatedCode);
      try {
        sessionStorage.setItem("hearth.pendingEmail", parsed.data.email);
      } catch {
        // Optional.
      }
      toast.success("Password reset and recovery code replaced");
      setDone(true);
    } catch (err) {
      setFormError(getErrorMessage(err, "We could not recover your account. Check your details and try again."));
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  };

  const downloadNewKit = () => {
    const text = [
      "SECURE KEEP RECOVERY KIT",
      "=======================",
      "",
      `Account: ${email}`,
      `Recovery code: ${newRecoveryCode}`,
      "",
      "Keep this file offline, somewhere only you can reach it.",
      "This code can reset your password and unlock your vault.",
      "Secure Keep cannot recover your vault without your password or this code.",
      "Anyone with this code can access your account. Do not email or text it.",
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

  if (done) {
    return (
      <div>
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-success-soft text-success">
          <CheckCircle2 className="h-5 w-5" />
        </span>
        <h1 className="mt-4 font-serif text-[32px] leading-[1.08] tracking-[-0.025em] text-foreground sm:text-[36px]">
          Your vault is back.
        </h1>
        <p className="mt-2.5 text-[14.5px] leading-relaxed text-muted-foreground">
          Your password was reset and the same vault keys are now wrapped with your new password. Every other session
          was signed out, and all old passkeys were removed.
        </p>

        <div className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            New recovery code
          </p>
          <p className="mt-2 break-words font-mono text-[17px] font-medium leading-[1.9] tracking-[0.08em] text-foreground sm:text-[19px]">
            {newRecoveryCode}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => void copy(newRecoveryCode, "Recovery code copied", { sensitive: true })}
            >
              <CopyIcon /> Copy code
            </Button>
            <Button type="button" variant="outline" className="flex-1" onClick={downloadNewKit}>
              <Download /> Download kit
            </Button>
          </div>
          <div className="mt-4 rounded-xl bg-warning-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-warning">
            Your old recovery code no longer works. Store this new code offline, not in your email or messages. We will
            show it once. Anyone with this code can access your account.
          </div>
          <label htmlFor="saved-new-code" className="mt-5 flex cursor-pointer items-start gap-3">
            <Checkbox
              id="saved-new-code"
              checked={savedNew}
              onCheckedChange={(v) => setSavedNew(v === true)}
              className="mt-0.5"
            />
            <span className="text-sm leading-snug text-foreground">
              I saved my new recovery code somewhere safe.
            </span>
          </label>
        </div>

        <div className="mt-4 rounded-xl bg-muted/60 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          Two-factor authentication was turned off as part of recovery. Sign in with your new password, then add a
          passkey and turn two-factor on again in the Security Center and Account settings.
        </div>
        <Button asChild size="lg" className="mt-5 w-full" aria-disabled={!savedNew}>
          <Link
            href="/login"
            onClick={(e) => {
              if (!savedNew) e.preventDefault();
            }}
          >
            Sign in with your new password <ArrowRight />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <KeyRound className="h-5 w-5" />
        </span>
        <h1 className="mt-4 font-serif text-[34px] leading-[1.06] tracking-[-0.025em] text-foreground sm:text-[38px]">
          Recover your vault.
        </h1>
        <p className="mt-3 text-[14.5px] leading-relaxed text-muted-foreground">
          Use the recovery code from your kit to set a new password. You will need the email tied to the account.
        </p>
      </div>

      {formError && (
        <div role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm leading-relaxed text-foreground">
          {formError}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="recover-email">Email address</Label>
          <Input
            id="recover-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => update("email", e.target.value)}
            aria-invalid={Boolean(errors.email)}
            disabled={busy}
          />
          <FieldError>{errors.email}</FieldError>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="recovery-code">Recovery code</Label>
          <Input
            id="recovery-code"
            name="recoveryCode"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="XXXXXX-XXXXXX-XXXXXX-…"
            value={recoveryCode}
            onChange={(e) => update("recoveryCode", e.target.value)}
            aria-invalid={Boolean(errors.recoveryCode)}
            disabled={busy}
            className="font-mono tracking-[0.06em]"
          />
          <FieldHint>Spaces and dashes are ignored. The code is not case-sensitive.</FieldHint>
          <FieldError>{errors.recoveryCode}</FieldError>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="new-password">New password</Label>
          <PasswordInput
            id="new-password"
            name="newPassword"
            autoComplete="new-password"
            placeholder="At least 10 characters"
            value={newPassword}
            onChange={(e) => update("newPassword", e.target.value)}
            aria-invalid={Boolean(errors.newPassword)}
            disabled={busy}
          />
          {newPassword && <PasswordStrength password={newPassword} />}
          <FieldError>{errors.newPassword}</FieldError>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="recover-confirm">Confirm new password</Label>
          <PasswordInput
            id="recover-confirm"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Type it again"
            value={confirmPassword}
            onChange={(e) => update("confirmPassword", e.target.value)}
            aria-invalid={Boolean(errors.confirmPassword)}
            disabled={busy}
          />
          <FieldError>{errors.confirmPassword}</FieldError>
        </div>

        <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
          {busy ? (
            <>
              <Loader2 className="animate-spin" /> {busyLabel || "Recovering…"}
            </>
          ) : (
            <>
              Reset password and keep my vault <ArrowRight />
            </>
          )}
        </Button>
      </form>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
