"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, LockKeyhole, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/components/vault-provider";
import { PasswordStrength } from "@/components/password-strength";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { Label, FieldError, FieldHint } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { PasswordInput } from "@/components/ui/password-input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { getErrorMessage } from "@/lib/api";
import { parseTags } from "@/lib/format";
import { resolveEntryFolderId } from "@/lib/folders";
import { DEFAULT_PASSWORD_OPTIONS, generatePassword } from "@/lib/password/generator";

type FieldErrors = Partial<Record<"name" | "username" | "password" | "url", string>>;

export function CredentialForm({ mode, entryId }: { mode: "new" | "edit"; entryId?: string }) {
  const router = useRouter();
  const { entries, folders, loading, createEntry, updateEntry, family } = useVault();
  const existing = entryId ? entries.find((e) => e.id === entryId) : undefined;

  const [name, setName] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [folderId, setFolderId] = React.useState("");
  const [tagsInput, setTagsInput] = React.useState("");
  const [favorite, setFavorite] = React.useState(false);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const initialized = React.useRef(false);

  React.useEffect(() => {
    if (mode !== "edit" || !existing || initialized.current) return;
    initialized.current = true;
    setName(existing.name);
    setUrl(existing.url);
    setUsername(existing.username);
    setPassword(existing.password);
    setNotes(existing.notes);
    setFolderId(resolveEntryFolderId(existing.folderId, folders) ?? "");
    setTagsInput(existing.tags.join(", "));
    setFavorite(existing.favorite);
  }, [mode, existing]);

  const generate = () => {
    try {
      const value = generatePassword(DEFAULT_PASSWORD_OPTIONS);
      setPassword(value);
      setErrors((p) => ({ ...p, password: undefined }));
      toast.success("Strong password generated", {
        description: "20 characters with upper, lower, numbers, and symbols. Saved only when you press Save.",
        icon: <Sparkles className="h-4 w-4 text-accent" />,
      });
    } catch {
      toast.error("Could not generate a password. Try again.");
    }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const next: FieldErrors = {};
    if (!name.trim()) next.name = "Give this credential a name.";
    if (!username.trim()) next.username = "Enter the username or email you sign in with.";
    if (!password) next.password = "Enter a password, or generate a strong one.";
    if (url.trim() && url.trim().length > 2048) next.url = "That address is too long.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        url: url.trim(),
        username: username.trim(),
        password,
        notes: notes.trim(),
        folderId: folderId || null,
        tags: parseTags(tagsInput),
        favorite,
      };
      if (mode === "new") {
        await createEntry(payload);
        toast.success("Saved successfully", {
          icon: <CheckCircle2 className="h-4 w-4 text-success" />,
          description: "Your credential was encrypted and added to your vault.",
        });
      } else if (entryId) {
        await updateEntry(entryId, payload);
        toast.success("Saved successfully", {
          icon: <CheckCircle2 className="h-4 w-4 text-success" />,
          description: "Your changes were encrypted and saved.",
        });
      }
      router.push("/app/vault");
    } catch (err) {
      setFormError(getErrorMessage(err, "Could not save this credential. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  if (mode === "edit" && loading) {
    return (
      <div className="mx-auto max-w-2xl">
        <Skeleton className="mb-4 h-5 w-28" />
        <Skeleton className="mb-3 h-9 w-64" />
        <Skeleton className="h-[560px] rounded-xl" />
      </div>
    );
  }

  if (mode === "edit" && !existing) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          icon={<KeyRound />}
          title="Credential not found"
          description="This credential does not exist in your vault, or it was deleted. Only the owner can edit it."
          action={
            <Button asChild variant="outline">
              <Link href="/app/vault">Back to My Vault</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/app/vault"
        className="mb-4 inline-flex h-9 items-center gap-1.5 rounded-lg pr-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Vault
      </Link>
      <PageHeader
        title={mode === "new" ? "Add credential" : "Edit credential"}
        description={
          mode === "new"
            ? "Everything you type here is encrypted on this device before it is saved."
            : existing?.name
              ? `Updating “${existing.name}”. People you shared it with will see the new version.`
              : undefined
        }
      />

      {formError && (
        <div role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm leading-relaxed text-foreground">
          {formError}
        </div>
      )}

      <Card>
        <CardContent className="pt-5 sm:pt-6">
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="cred-name">Website or service name</Label>
              <Input
                id="cred-name"
                name="name"
                placeholder="Northstar Bank"
                autoComplete="off"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors((p) => ({ ...p, name: undefined }));
                }}
                aria-invalid={Boolean(errors.name)}
                disabled={busy}
                autoFocus={mode === "new"}
              />
              <FieldError>{errors.name}</FieldError>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cred-url">Website address <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Input
                id="cred-url"
                name="url"
                inputMode="url"
                placeholder="https://example.com"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setErrors((p) => ({ ...p, url: undefined }));
                }}
                aria-invalid={Boolean(errors.url)}
                disabled={busy}
              />
              <FieldError>{errors.url}</FieldError>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cred-username">Email or username</Label>
              <Input
                id="cred-username"
                name="username"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="you@example.com"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setErrors((p) => ({ ...p, username: undefined }));
                }}
                aria-invalid={Boolean(errors.username)}
                disabled={busy}
              />
              <FieldError>{errors.username}</FieldError>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="cred-password">Password</Label>
                <button
                  type="button"
                  onClick={generate}
                  disabled={busy}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Generate strong password
                </button>
              </div>
              <PasswordInput
                id="cred-password"
                name="password"
                autoComplete="new-password"
                placeholder="Enter or generate a password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrors((p) => ({ ...p, password: undefined }));
                }}
                aria-invalid={Boolean(errors.password)}
                disabled={busy}
              />
              {password && <PasswordStrength password={password} />}
              <FieldError>{errors.password}</FieldError>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cred-notes">Notes <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Textarea
                id="cred-notes"
                name="notes"
                placeholder="Recovery questions, account number, renewal date…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={busy}
                maxLength={20000}
                className="min-h-[104px]"
              />
              <FieldHint>Notes are encrypted with the rest of this credential.</FieldHint>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cred-folder">Folder</Label>
                <Select
                  id="cred-folder"
                  name="folderId"
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  disabled={busy}
                >
                  <option value="">Uncategorized</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </Select>
                <FieldHint>Folders are private to your account. Create or rename them in My Vault.</FieldHint>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cred-tags">Tags</Label>
                <Input
                  id="cred-tags"
                  name="tags"
                  placeholder="finance, family"
                  autoComplete="off"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  disabled={busy}
                />
                <FieldHint>Separate tags with commas. Up to 12.</FieldHint>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background/50 px-4 py-3.5">
              <div>
                <Label htmlFor="cred-favorite" className="cursor-pointer text-sm">Mark as favorite</Label>
                <p className="mt-1 text-[12.5px] text-muted-foreground">Favorites stay at the top of your filters.</p>
              </div>
              <Switch id="cred-favorite" checked={favorite} onCheckedChange={setFavorite} disabled={busy} />
            </div>

            <div className="flex items-center gap-2.5 rounded-xl bg-muted/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
              <LockKeyhole className="h-4 w-4 shrink-0 text-primary" />
              Encrypted on this device with AES-256-GCM. The server stores ciphertext and a sealed copy of this item&apos;s
              key only.
              {mode === "edit" && family?.family && (
                <span className="hidden sm:inline">Shared members receive the updated version automatically.</span>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-5 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => router.push("/app/vault")} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy} className="sm:min-w-[170px]">
                {busy ? (
                  <>
                    <Loader2 className="animate-spin" /> Encrypting and saving…
                  </>
                ) : (
                  <>
                    <Save /> {mode === "new" ? "Save credential" : "Save changes"}
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
