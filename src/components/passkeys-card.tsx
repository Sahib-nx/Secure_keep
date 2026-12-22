"use client";

import * as React from "react";
import { Fingerprint, KeyRound, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { fetchKdfForEmail, useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api";
import { deriveAuthSecret } from "@/lib/crypto/kdf";
import { formatDateTime, relativeTime } from "@/lib/format";
import {
  forgetStoredDeviceKey,
  hasStoredDeviceKey,
  passkeyErrorMessage,
  registerPasskey,
  supportsPasskeys,
} from "@/lib/passkeys";
import type { PasskeyInfo } from "@/lib/types";

export function PasskeysCard() {
  const { keyring, user, lock } = useAuth();
  const [passkeys, setPasskeys] = React.useState<PasskeyInfo[] | null>(null);
  const [localKeys, setLocalKeys] = React.useState<Set<string>>(() => new Set());
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [supported, setSupported] = React.useState(true);
  const [addOpen, setAddOpen] = React.useState(false);
  const [addPassword, setAddPassword] = React.useState("");
  const [addError, setAddError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState<PasskeyInfo | null>(null);
  const [removeBusy, setRemoveBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const res = await apiFetch<{ passkeys: PasskeyInfo[] }>("/api/passkeys");
      setPasskeys(res.passkeys);
      setLoadError(null);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        lock();
        return;
      }
      setLoadError(getErrorMessage(err, "Could not load your passkeys."));
    }
  }, [lock]);

  React.useEffect(() => {
    setSupported(supportsPasskeys());
    void load();
  }, [load]);

  React.useEffect(() => {
    if (!passkeys) return;
    let cancelled = false;
    void (async () => {
      const entries = await Promise.all(
        passkeys.map(async (p) => [p.credentialId, await hasStoredDeviceKey(p.credentialId)] as const),
      );
      if (cancelled) return;
      setLocalKeys(new Set(entries.filter(([, ok]) => ok).map(([id]) => id)));
    })();
    return () => {
      cancelled = true;
    };
  }, [passkeys]);

  const openAddDialog = () => {
    if (!keyring) {
      toast.error("Unlock your vault before you add a passkey.");
      return;
    }
    if (!supportsPasskeys()) {
      toast.error("Passkeys are not available in this browser.");
      return;
    }
    setAddPassword("");
    setAddError(null);
    setAddOpen(true);
  };

  const submitAddPasskey = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!keyring) {
      setAddError("Unlock your vault before you add a passkey.");
      return;
    }
    if (!user?.email) {
      setAddError("Could not read your account email. Reload the page and try again.");
      return;
    }
    if (!addPassword) {
      setAddError("Enter your account password.");
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      const kdf = await fetchKdfForEmail(user.email);
      const authSecret = await deriveAuthSecret(addPassword, kdf);
      const passkey = await registerPasskey(keyring, authSecret);
      setPasskeys((prev) => [passkey, ...(prev ?? [])]);
      setLocalKeys((prev) => new Set(prev).add(passkey.credentialId));
      setAddOpen(false);
      setAddPassword("");
      toast.success("Passkey added", {
        description: "Next time, use it to sign in on this device.",
      });
    } catch (err) {
      setAddError(passkeyErrorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await apiFetch(`/api/passkeys/${removing.id}`, { method: "DELETE" });
      await forgetStoredDeviceKey(removing.credentialId);
      setPasskeys((prev) => (prev ?? []).filter((p) => p.id !== removing.id));
      setLocalKeys((prev) => {
        const next = new Set(prev);
        next.delete(removing.credentialId);
        return next;
      });
      toast.success("Passkey removed", { description: `${removing.deviceName} can no longer use that passkey.` });
      setRemoving(null);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not remove that passkey."));
    } finally {
      setRemoveBusy(false);
    }
  };

  return (
    <Card className="mt-5">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-[15px]">
            <Fingerprint className="h-4 w-4 text-primary" /> Passkeys and devices
          </CardTitle>
          <CardDescription className="mt-1">
            Sign in with your fingerprint, face recognition, screen lock, or a security key. Your device chooses the
            method. Secure Keep never sees your fingerprint or face.
          </CardDescription>
        </div>
        <Button size="sm" onClick={openAddDialog} disabled={adding || !supported}>
          {adding ? <Loader2 className="animate-spin" /> : <Plus />}
          {adding ? "Waiting for your device…" : "Add a passkey"}
        </Button>
      </CardHeader>
      <CardContent className="pt-3">
        {!supported && (
          <p className="mb-3 rounded-xl bg-muted/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
            This browser does not support passkeys. Use your email and password. Passkeys need HTTPS or localhost.
          </p>
        )}
        {loadError && (
          <div role="alert" className="mb-3 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">
            {loadError}{" "}
            <button type="button" className="font-medium text-primary underline" onClick={() => void load()}>
              Try again
            </button>
          </div>
        )}
        {passkeys === null && !loadError ? (
          <div className="space-y-2.5">
            <Skeleton className="h-[66px] w-full" />
            <Skeleton className="h-[66px] w-full" />
          </div>
        ) : passkeys && passkeys.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center">
            <p className="text-sm font-semibold text-foreground">No passkeys yet</p>
            <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
              Add a passkey on this device. Then you can sign in without typing your email or password. When the device
              asks, use its fingerprint, face recognition, screen lock, or another supported method.
            </p>
          </div>
        ) : passkeys ? (
          <ul className="space-y-2.5">
            {passkeys.map((passkey) => {
              const onThisDevice = localKeys.has(passkey.credentialId);
              return (
                <li
                  key={passkey.id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[13.5px] font-semibold text-foreground">{passkey.deviceName}</p>
                      {onThisDevice && <Badge variant="success" className="px-2 py-0 text-[10.5px]">Vault opens here</Badge>}
                      {passkey.backedUp && <Badge variant="secondary" className="px-2 py-0 text-[10.5px]">Synced passkey</Badge>}
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                      Added {formatDateTime(passkey.createdAt)} ·{" "}
                      {passkey.lastUsedAt ? `Last used ${relativeTime(passkey.lastUsedAt)}` : "Not used yet"}
                    </p>
                  </div>
                  <Button
                    variant="destructive-outline"
                    size="sm"
                    className="self-start"
                    onClick={() => setRemoving(passkey)}
                  >
                    <Trash2 /> Remove
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <p className="mt-3.5 text-[12px] leading-relaxed text-muted-foreground">
          A passkey signs you in. The vault unlocks only on a device that holds its wrapped key. On a new device, sign in
          with your passkey and then enter your password once to unlock, or add a new passkey here after you unlock.
        </p>
      </CardContent>

      <Dialog open={addOpen} onOpenChange={(open) => !open && !adding && setAddOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <KeyRound className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Add a passkey</DialogTitle>
            <DialogDescription>
              Enter your account password to confirm it is you. Your password stays in this browser and is never sent.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void submitAddPasskey(e)} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="passkey-add-password">Account password</Label>
              <PasswordInput
                id="passkey-add-password"
                autoComplete="current-password"
                value={addPassword}
                onChange={(e) => setAddPassword(e.target.value)}
                disabled={adding}
                autoFocus
              />
            </div>
            {addError && (
              <p role="alert" className="text-[12.5px] text-destructive">
                {addError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)} disabled={adding}>
                Cancel
              </Button>
              <Button type="submit" disabled={adding}>
                {adding ? (
                  <>
                    <Loader2 className="animate-spin" /> Waiting for your device…
                  </>
                ) : (
                  <>
                    <Plus /> Continue
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(removing)} onOpenChange={(open) => !open && !removeBusy && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <Trash2 className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Remove this passkey?</DialogTitle>
            <DialogDescription>
              {removing
                ? `${removing.deviceName} will no longer be able to sign in with this passkey. Your password and other passkeys keep working.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)} disabled={removeBusy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void confirmRemove()} disabled={removeBusy}>
              {removeBusy ? <><Loader2 className="animate-spin" /> Removing…</> : <><Trash2 /> Remove passkey</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
