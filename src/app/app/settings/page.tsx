"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  CheckCircle2,
  Copy,
  DatabaseBackup,
  Download,
  FileKey2,
  KeyRound,
  Loader2,
  LockKeyhole,
  Mail,
  Moon,
  RefreshCw,
  Save,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Sun,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { fetchKdfForEmail, useAuth } from "@/components/auth-provider";
import { PasswordStrength } from "@/components/password-strength";
import { useTheme } from "@/components/theme-provider";
import { useVault } from "@/components/vault-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label, FieldError, FieldHint } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { PasswordInput } from "@/components/ui/password-input";
import { useCopy } from "@/hooks/use-copy";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api";
import { createBackupFile, openBackupFile, type BackupPayload } from "@/lib/crypto/backup";
import { deriveAuthSecret, derivePasswordKeys, generateKdfParams } from "@/lib/crypto/kdf";
import { buildRecoveryBundle, rewrapKeyring, wrapRecoveryBundle } from "@/lib/crypto/keyring";
import { generateRecoveryCode, recoveryKekFor, recoveryVerifierFor } from "@/lib/crypto/recovery";
import { flattenZodError, clientPasswordChangeSchema } from "@/lib/validation";
import type { AuthResponse, PublicUser } from "@/lib/types";
import { cn } from "@/lib/utils";

function downloadTextFile(filename: string, text: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function SectionIcon({ children, tone = "primary" }: { children: React.ReactNode; tone?: "primary" | "accent" | "muted" | "danger" }) {
  const tones = {
    primary: "bg-primary/10 text-primary",
    accent: "bg-accent-soft text-accent",
    muted: "bg-muted text-foreground",
    danger: "bg-destructive/10 text-destructive",
  };
  return <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl [&_svg]:h-[19px] [&_svg]:w-[19px]", tones[tone])}>{children}</span>;
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, keyring, setUser, logout } = useAuth();
  const { entries, folders, notes, importBackup } = useVault();
  const { copy } = useCopy();
  const { theme, setTheme } = useTheme();
  const email = user?.email ?? "";

  /* ---------------- Profile ---------------- */
  const [profileName, setProfileName] = React.useState("");
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [profileBusy, setProfileBusy] = React.useState(false);
  React.useEffect(() => {
    setProfileName(user?.name ?? "");
  }, [user?.name]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileError(null);
    if (!profileName.trim()) {
      setProfileError("Enter your name.");
      return;
    }
    setProfileBusy(true);
    try {
      const res = await apiFetch<{ user: PublicUser }>("/api/account/profile", {
        method: "PATCH",
        body: { name: profileName.trim() },
      });
      setUser(res.user);
      toast.success("Saved successfully", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: "Your profile name was updated.",
      });
    } catch (err) {
      setProfileError(getErrorMessage(err, "Could not update your profile."));
    } finally {
      setProfileBusy(false);
    }
  };

  /* ---------------- Password ---------------- */
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [pwErrors, setPwErrors] = React.useState<Partial<Record<"currentPassword" | "newPassword" | "confirmPassword", string>>>({});
  const [pwError, setPwError] = React.useState<string | null>(null);
  const [pwBusy, setPwBusy] = React.useState(false);
  const [pwStep, setPwStep] = React.useState("");

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPwError(null);
    const parsed = clientPasswordChangeSchema.safeParse({ currentPassword, newPassword, confirmPassword });
    if (!parsed.success) {
      const flat = flattenZodError(parsed.error);
      setPwErrors({ currentPassword: flat.currentPassword, newPassword: flat.newPassword, confirmPassword: flat.confirmPassword });
      return;
    }
    setPwErrors({});
    setPwBusy(true);
    try {
      if (!keyring || !user) throw new Error("Your vault is locked. Unlock it and try again.");
      setPwStep("Checking your current password…");
      const kdf = await fetchKdfForEmail(user.email);
      const currentAuthSecret = await deriveAuthSecret(parsed.data.currentPassword, kdf);
      setPwStep("Wrapping your vault keys with the new password…");
      const newKdf = generateKdfParams();
      const { authSecret: newAuthSecret, kek } = await derivePasswordKeys(parsed.data.newPassword, newKdf);
      const envelopes = await rewrapKeyring(kek, keyring);
      setPwStep("Saving your new password…");
      await apiFetch("/api/account/password", {
        method: "POST",
        body: {
          currentAuthSecret,
          newAuthSecret,
          newKdf,
          wrappedVaultKey: envelopes.vault,
          wrappedIdentityKey: envelopes.identity,
        },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password changed", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: "Other sessions were signed out. Your vault data was not re-encrypted.",
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "INVALID_CURRENT_PASSWORD") {
        setPwErrors({ currentPassword: err.message });
      } else {
        setPwError(getErrorMessage(err, "Could not change your password."));
      }
    } finally {
      setPwBusy(false);
      setPwStep("");
    }
  };

  /* ---------------- MFA ---------------- */
  const [setupOpen, setSetupOpen] = React.useState(false);
  const [mfaStep, setMfaStep] = React.useState<"loading" | "scan" | "backup" | "error">("loading");
  const [setupQr, setSetupQr] = React.useState<string | null>(null);
  const [setupSecret, setSetupSecret] = React.useState("");
  const [setupCode, setSetupCode] = React.useState("");
  const [setupError, setSetupError] = React.useState<string | null>(null);
  const [setupBusy, setSetupBusy] = React.useState(false);
  const [backupCodes, setBackupCodes] = React.useState<string[]>([]);
  const [backupSaved, setBackupSaved] = React.useState(false);

  const startMfaSetup = async () => {
    setSetupOpen(true);
    setMfaStep("loading");
    setSetupError(null);
    setSetupCode("");
    setSetupQr(null);
    setSetupSecret("");
    setBackupCodes([]);
    setBackupSaved(false);
    try {
      const res = await apiFetch<{ secret: string; otpauthUrl: string }>("/api/account/mfa/setup", { method: "POST" });
      setSetupSecret(res.secret);
      try {
        const qr = await QRCode.toDataURL(res.otpauthUrl, {
          width: 224,
          margin: 1,
          color: { dark: "#17211d", light: "#ffffff" },
        });
        setSetupQr(qr);
      } catch {
        setSetupQr(null);
      }
      setMfaStep("scan");
    } catch (err) {
      setSetupError(getErrorMessage(err, "Could not start two-factor setup."));
      setMfaStep("error");
    }
  };

  const confirmMfaSetup = async (event: React.FormEvent) => {
    event.preventDefault();
    setSetupError(null);
    if (!/^\d{6}$/.test(setupCode.trim())) {
      setSetupError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setSetupBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; backupCodes: string[] }>("/api/account/mfa/enable", {
        method: "POST",
        body: { code: setupCode.trim() },
      });
      setBackupCodes(res.backupCodes);
      setMfaStep("backup");
      if (user) setUser({ ...user, mfaEnabled: true });
      toast.success("Two-factor authentication is on", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: "You will be asked for a code each time you sign in.",
      });
    } catch (err) {
      setSetupError(getErrorMessage(err, "That code did not work. Try again."));
    } finally {
      setSetupBusy(false);
    }
  };

  const closeSetup = () => {
    if (setupBusy) return;
    setSetupOpen(false);
    setSetupCode("");
    setSetupError(null);
    setSetupQr(null);
    setSetupSecret("");
    setBackupCodes([]);
    setBackupSaved(false);
  };

  const [disableOpen, setDisableOpen] = React.useState(false);
  const [disablePassword, setDisablePassword] = React.useState("");
  const [disableCode, setDisableCode] = React.useState("");
  const [disableError, setDisableError] = React.useState<string | null>(null);
  const [disableBusy, setDisableBusy] = React.useState(false);

  const confirmDisableMfa = async (event: React.FormEvent) => {
    event.preventDefault();
    setDisableError(null);
    if (!disablePassword || !disableCode.trim()) {
      setDisableError("Enter your password and a current authenticator or backup code.");
      return;
    }
    setDisableBusy(true);
    try {
      if (!user) throw new Error("Not signed in.");
      const kdf = await fetchKdfForEmail(user.email);
      const currentAuthSecret = await deriveAuthSecret(disablePassword, kdf);
      await apiFetch("/api/account/mfa/disable", {
        method: "POST",
        body: { currentAuthSecret, code: disableCode.trim() },
      });
      setUser({ ...user, mfaEnabled: false });
      setDisableOpen(false);
      setDisablePassword("");
      setDisableCode("");
      toast.success("Two-factor authentication is off", {
        description: "Your password alone can now open your account.",
      });
    } catch (err) {
      setDisableError(getErrorMessage(err, "Could not turn off two-factor authentication."));
    } finally {
      setDisableBusy(false);
    }
  };

  /* ---------------- Recovery kit ---------------- */
  const [recOpen, setRecOpen] = React.useState(false);
  const [recStep, setRecStep] = React.useState<"confirm" | "show">("confirm");
  const [recPassword, setRecPassword] = React.useState("");
  const [recError, setRecError] = React.useState<string | null>(null);
  const [recBusy, setRecBusy] = React.useState(false);
  const [recCode, setRecCode] = React.useState("");
  const [recConfirmed, setRecConfirmed] = React.useState(false);

  const openRecovery = () => {
    setRecStep("confirm");
    setRecPassword("");
    setRecError(null);
    setRecCode("");
    setRecConfirmed(false);
    setRecOpen(true);
  };

  const generateNewRecovery = async (event: React.FormEvent) => {
    event.preventDefault();
    setRecError(null);
    if (!recPassword) {
      setRecError("Enter your current password.");
      return;
    }
    setRecBusy(true);
    try {
      if (!user || !keyring) throw new Error("Your vault is locked. Unlock it and try again.");
      const kdf = await fetchKdfForEmail(user.email);
      const currentAuthSecret = await deriveAuthSecret(recPassword, kdf);
      const code = generateRecoveryCode();
      const recoveryKek = await recoveryKekFor(code);
      const bundle = await buildRecoveryBundle(keyring);
      const wrappedRecoveryBundle = await wrapRecoveryBundle(bundle, recoveryKek);
      const recoveryVerifier = await recoveryVerifierFor(code);
      await apiFetch("/api/account/recovery", {
        method: "POST",
        body: { currentAuthSecret, recoveryVerifier, wrappedRecoveryBundle },
      });
      setRecCode(code);
      setRecPassword("");
      setRecConfirmed(false);
      setRecStep("show");
      toast.success("New recovery code created", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: "Your previous recovery code no longer works.",
      });
    } catch (err) {
      setRecError(getErrorMessage(err, "Could not generate a new recovery code."));
    } finally {
      setRecBusy(false);
    }
  };

  const downloadRecoveryKit = () => {
    downloadTextFile(
      "secure-keep-recovery-kit.txt",
      [
        "SECURE KEEP RECOVERY KIT",
        "========================",
        "",
        `Account: ${email}`,
        `Recovery code: ${recCode}`,
        "",
        "Keep this file offline, somewhere only you can reach it.",
        "This code can reset your password and unlock your vault.",
        "Your previous recovery code no longer works.",
        "Anyone with this code can access your account. Do not email or text it.",
        "",
      ].join("\n"),
    );
    toast.success("Recovery kit downloaded", { description: "Store it offline in a safe place." });
  };

  /* ---------------- Backup export ---------------- */
  const [exportOpen, setExportOpen] = React.useState(false);
  const [exportPass, setExportPass] = React.useState("");
  const [exportConfirm, setExportConfirm] = React.useState("");
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [exportBusy, setExportBusy] = React.useState(false);

  const runExport = async (event: React.FormEvent) => {
    event.preventDefault();
    setExportError(null);
    if (exportPass.length < 10) {
      setExportError("Use a backup passphrase of at least 10 characters.");
      return;
    }
    if (exportPass !== exportConfirm) {
      setExportError("The backup passphrases do not match.");
      return;
    }
    setExportBusy(true);
    try {
      const file = await createBackupFile(exportPass, {
        entries: entries.map((e) => ({
          name: e.name,
          url: e.url,
          username: e.username,
          password: e.password,
          notes: e.notes,
          folder: folders.find((f) => f.id === e.folderId)?.name ?? "",
          tags: e.tags,
          favorite: e.favorite,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
        })),
        notes: notes.map((n) => ({
          title: n.title,
          content: n.content,
          category: n.category,
          tags: n.tags,
          favorite: n.favorite,
          createdAt: n.createdAt,
          updatedAt: n.updatedAt,
        })),
      });
      downloadTextFile(
        `secure-keep-backup-${new Date().toISOString().slice(0, 10)}.hearth`,
        JSON.stringify(file, null, 2),
        "application/json",
      );
      setExportOpen(false);
      setExportPass("");
      setExportConfirm("");
      toast.success("Encrypted backup downloaded", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: "Only your backup passphrase can open it. Store it separately from the file.",
      });
    } catch (err) {
      setExportError(getErrorMessage(err, "Could not create the backup."));
    } finally {
      setExportBusy(false);
    }
  };

  /* ---------------- Backup import ---------------- */
  const [importOpen, setImportOpen] = React.useState(false);
  const [importStep, setImportStep] = React.useState<"choose" | "preview">("choose");
  const [importFile, setImportFile] = React.useState<File | null>(null);
  const [importPass, setImportPass] = React.useState("");
  const [importError, setImportError] = React.useState<string | null>(null);
  const [importBusy, setImportBusy] = React.useState(false);
  const [importData, setImportData] = React.useState<BackupPayload | null>(null);
  const [fileInputKey, setFileInputKey] = React.useState(0);

  const resetImport = () => {
    setImportStep("choose");
    setImportFile(null);
    setImportPass("");
    setImportError(null);
    setImportData(null);
    setFileInputKey((k) => k + 1);
  };

  const decryptImport = async (event: React.FormEvent) => {
    event.preventDefault();
    setImportError(null);
    if (!importFile) {
      setImportError("Choose a Secure Keep backup file first.");
      return;
    }
    if (importFile.size > 25 * 1024 * 1024) {
      setImportError("That file is larger than 25 MB. Secure Keep backups are normally much smaller.");
      return;
    }
    if (!importPass) {
      setImportError("Enter the backup passphrase.");
      return;
    }
    setImportBusy(true);
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await importFile.text());
      } catch {
        throw new Error("This is not a valid Secure Keep backup file.");
      }
      const payload = await openBackupFile(parsed, importPass);
      setImportData(payload);
      setImportStep("preview");
    } catch (err) {
      setImportError(getErrorMessage(err, "Could not open the backup."));
    } finally {
      setImportBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!importData) return;
    setImportBusy(true);
    setImportError(null);
    try {
      const res = await importBackup(importData.entries, importData.notes);
      setImportOpen(false);
      resetImport();
      toast.success("Backup imported", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
        description: `${res.entries} credential${res.entries === 1 ? "" : "s"} and ${res.notes} note${res.notes === 1 ? "" : "s"} were encrypted with new keys and added to your vault.`,
      });
    } catch (err) {
      setImportError(getErrorMessage(err, "The import stopped early. Some items may have been added. Check your vault and try again."));
    } finally {
      setImportBusy(false);
    }
  };

  /* ---------------- Delete account ---------------- */
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deletePassword, setDeletePassword] = React.useState("");
  const [deleteText, setDeleteText] = React.useState("");
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);

  const confirmDeleteAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setDeleteError(null);
    if (deleteText !== "DELETE") {
      setDeleteError('Type DELETE in capital letters to confirm.');
      return;
    }
    if (!deletePassword) {
      setDeleteError("Enter your password.");
      return;
    }
    setDeleteBusy(true);
    try {
      if (!user) throw new Error("Not signed in.");
      const kdf = await fetchKdfForEmail(user.email);
      const currentAuthSecret = await deriveAuthSecret(deletePassword, kdf);
      await apiFetch("/api/account/delete", { method: "DELETE", body: { currentAuthSecret } });
      await logout();
      toast.success("Account deleted", { description: "Your vault items, notes, shares, and sessions were removed." });
      router.replace("/");
    } catch (err) {
      setDeleteError(getErrorMessage(err, "Could not delete your account."));
    } finally {
      setDeleteBusy(false);
    }
  };

  if (!user) return null;

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Account Settings"
        description="Manage your profile, password, sign-in security, recovery kit, and encrypted backups."
      />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        {/* Left column */}
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex-row items-start gap-3.5 space-y-0">
              <SectionIcon><Mail /></SectionIcon>
              <div>
                <CardTitle>Profile</CardTitle>
                <CardDescription className="mt-1">Your name and sign-in email.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveProfile} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="profile-name">Name</Label>
                  <Input
                    id="profile-name"
                    value={profileName}
                    onChange={(e) => {
                      setProfileName(e.target.value);
                      setProfileError(null);
                    }}
                    maxLength={80}
                    disabled={profileBusy}
                    aria-invalid={Boolean(profileError)}
                  />
                  <FieldError>{profileError}</FieldError>
                </div>
                <div className="space-y-1.5">
                  <Label>Email address</Label>
                  <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3.5 py-2 md:min-h-10">
                    <span className="min-w-0 truncate text-sm text-foreground">{user.email}</span>
                    <Badge variant="success" className="shrink-0 gap-1 px-2 py-0 text-[10.5px]">
                      <CheckCircle2 className="h-2.5 w-2.5" /> Verified
                    </Badge>
                  </div>
                  <FieldHint>The email is used for sign-in and cannot be changed here.</FieldHint>
                </div>
                <Button type="submit" disabled={profileBusy || profileName.trim() === user.name}>
                  {profileBusy ? (<><Loader2 className="animate-spin" /> Saving…</>) : (<><Save /> Save profile</>)}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start gap-3.5 space-y-0">
              <SectionIcon tone="accent"><KeyRound /></SectionIcon>
              <div>
                <CardTitle>Change password</CardTitle>
                <CardDescription className="mt-1">
                  Your vault keys are re-wrapped with the new password. Items are not re-encrypted, and other sessions are signed out.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {pwError && (
                <div role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">
                  {pwError}
                </div>
              )}
              <form onSubmit={changePassword} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="pw-current">Current password</Label>
                  <PasswordInput
                    id="pw-current"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      setPwErrors((p) => ({ ...p, currentPassword: undefined }));
                    }}
                    aria-invalid={Boolean(pwErrors.currentPassword)}
                    disabled={pwBusy}
                  />
                  <FieldError>{pwErrors.currentPassword}</FieldError>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pw-new">New password</Label>
                  <PasswordInput
                    id="pw-new"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setPwErrors((p) => ({ ...p, newPassword: undefined }));
                    }}
                    aria-invalid={Boolean(pwErrors.newPassword)}
                    disabled={pwBusy}
                  />
                  {newPassword && <PasswordStrength password={newPassword} />}
                  <FieldError>{pwErrors.newPassword}</FieldError>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pw-confirm">Confirm new password</Label>
                  <PasswordInput
                    id="pw-confirm"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setPwErrors((p) => ({ ...p, confirmPassword: undefined }));
                    }}
                    aria-invalid={Boolean(pwErrors.confirmPassword)}
                    disabled={pwBusy}
                  />
                  <FieldError>{pwErrors.confirmPassword}</FieldError>
                </div>
                <Button type="submit" disabled={pwBusy}>
                  {pwBusy ? (<><Loader2 className="animate-spin" /> {pwStep || "Changing password…"}</>) : (<><LockKeyhole /> Change password</>)}
                </Button>
                <p className="text-[12px] leading-relaxed text-muted-foreground">
                  Forgot your current password? Use your recovery kit from the sign-in page instead.
                </p>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start gap-3.5 space-y-0">
              <SectionIcon><FileKey2 /></SectionIcon>
              <div>
                <CardTitle>Recovery kit</CardTitle>
                <CardDescription className="mt-1">
                  Your recovery code can reset your password and unlock your vault. Generate a new one if the old code was lost or exposed.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={openRecovery}>
                <RefreshCw /> Generate new recovery code
              </Button>
              <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
                Creating a new code immediately invalidates the old one. Store it offline. Secure Keep cannot recover your vault without your password or this code.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-5">
          <Card id="security" className="scroll-mt-24">
            <CardHeader className="flex-row items-start gap-3.5 space-y-0">
              <SectionIcon><Smartphone /></SectionIcon>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>Two-factor authentication</CardTitle>
                  <Badge variant={user.mfaEnabled ? "success" : "secondary"}>{user.mfaEnabled ? "On" : "Off"}</Badge>
                </div>
                <CardDescription className="mt-1">
                  Add a 6-digit code from an authenticator app when you sign in. Backup codes help if you lose your phone.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {user.mfaEnabled ? (
                <>
                  <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
                    Two-factor authentication is protecting your account. Recovery with your kit turns it off, so you can enroll again.
                  </p>
                  <Button
                    variant="destructive-outline"
                    onClick={() => {
                      setDisablePassword("");
                      setDisableCode("");
                      setDisableError(null);
                      setDisableOpen(true);
                    }}
                  >
                    <ShieldOff /> Turn off two-factor
                  </Button>
                </>
              ) : (
                <>
                  <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
                    Use any TOTP app such as 1Password, Authy, Aegis, or Google Authenticator. Setup takes about a minute.
                  </p>
                  <Button onClick={() => void startMfaSetup()}>
                    <ShieldCheck /> Set up two-factor
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          <Card id="backup" className="scroll-mt-24">
            <CardHeader className="flex-row items-start gap-3.5 space-y-0">
              <SectionIcon tone="accent"><DatabaseBackup /></SectionIcon>
              <div>
                <CardTitle>Backup and recovery</CardTitle>
                <CardDescription className="mt-1">
                  Export your {entries.length} credential{entries.length === 1 ? "" : "s"} and {notes.length} note{notes.length === 1 ? "" : "s"} in one encrypted file, or import a previous backup.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    setExportPass("");
                    setExportConfirm("");
                    setExportError(null);
                    setExportOpen(true);
                  }}
                >
                  <Download /> Export encrypted backup
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    resetImport();
                    setImportOpen(true);
                  }}
                >
                  <Upload /> Import backup
                </Button>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl bg-muted/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  Backups are always encrypted on this device with AES-256-GCM and a passphrase you choose. Plaintext
                  export does not exist. If you lose both your password and your recovery code, vault data cannot be
                  recovered by anyone.
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start gap-3.5 space-y-0">
              <SectionIcon tone="muted">{theme === "dark" ? <Moon /> : <Sun />}</SectionIcon>
              <div>
                <CardTitle>Appearance</CardTitle>
                <CardDescription className="mt-1">Choose how Secure Keep looks on this device.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  aria-pressed={theme === "light"}
                  className={cn(
                    "flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors",
                    theme === "light" ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-background/40 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Sun className="h-4 w-4" /> Light
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  aria-pressed={theme === "dark"}
                  className={cn(
                    "flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors",
                    theme === "dark" ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-background/40 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Moon className="h-4 w-4" /> Dark
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Danger zone */}
      <Card className="mt-5 border-destructive/25">
        <CardContent className="flex flex-col gap-4 pt-5 sm:flex-row sm:items-center sm:justify-between sm:pt-6">
          <div className="flex items-start gap-3.5">
            <SectionIcon tone="danger"><TriangleAlert /></SectionIcon>
            <div>
              <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">Delete account</h2>
              <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
                Permanently remove your account, vault credentials, secure notes, key envelopes, sessions, family
                membership, and shares. Other members keep their own vaults. This cannot be undone.
              </p>
            </div>
          </div>
          <Button
            variant="destructive-outline"
            className="shrink-0 self-start sm:self-auto"
            onClick={() => {
              setDeletePassword("");
              setDeleteText("");
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          >
            <Trash2 /> Delete my account
          </Button>
        </CardContent>
      </Card>

      {/* ---------- MFA setup dialog ---------- */}
      <Dialog open={setupOpen} onOpenChange={(open) => !open && closeSetup()}>
        <DialogContent variant="sheet">
          <DialogHeader>
            <DialogTitle>Set up two-factor authentication</DialogTitle>
            <DialogDescription>
              {mfaStep === "backup"
                ? "Save these backup codes. Each one works once if you lose access to your authenticator app."
                : "Scan the QR code with your authenticator app, then enter the 6-digit code it shows."}
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-y-auto px-5 py-3 sm:px-6">
            {mfaStep === "loading" && (
              <div className="flex flex-col items-center py-10 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <p className="mt-3 text-sm text-muted-foreground">Creating your secret…</p>
              </div>
            )}
            {mfaStep === "error" && (
              <div className="space-y-3 py-2">
                <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">{setupError}</div>
                <Button onClick={() => void startMfaSetup()}>Try again</Button>
              </div>
            )}
            {mfaStep === "scan" && (
              <form id="mfa-setup-form" onSubmit={confirmMfaSetup} className="space-y-4">
                {setupQr ? (
                  <div className="mx-auto w-fit rounded-2xl border border-border bg-white p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={setupQr} alt="QR code for adding Secure Keep to your authenticator app" className="h-[196px] w-[196px]" />
                  </div>
                ) : (
                  <p className="rounded-xl bg-muted/60 px-3.5 py-3 text-[12.5px] text-muted-foreground">
                    The QR code could not be drawn here. Add the secret below manually in your authenticator app.
                  </p>
                )}
                <div className="rounded-xl border border-border bg-background/40 px-3.5 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Manual setup secret</p>
                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    <code className="min-w-0 break-all font-mono text-[13px] tracking-[0.06em] text-foreground">{setupSecret}</code>
                    <button
                      type="button"
                      onClick={() => void copy(setupSecret, "Setup secret copied", { sensitive: true })}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label="Copy setup secret"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {setupError && (
                  <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] text-foreground">{setupError}</div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="mfa-setup-code">6-digit code from your app</Label>
                  <Input
                    id="mfa-setup-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    maxLength={6}
                    value={setupCode}
                    onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    disabled={setupBusy}
                    className="h-12 text-center font-mono text-[20px] tracking-[0.3em] md:h-12"
                  />
                </div>
              </form>
            )}
            {mfaStep === "backup" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {backupCodes.map((code) => (
                    <code key={code} className="rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-center font-mono text-[13px] tracking-[0.06em] text-foreground">
                      {code}
                    </code>
                  ))}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => void copy(backupCodes.join("\n"), "Backup codes copied", { sensitive: true })}
                  >
                    <Copy /> Copy codes
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      downloadTextFile(
                        "secure-keep-backup-codes.txt",
                        ["SECURE KEEP TWO-FACTOR BACKUP CODES", "===================================", "", `Account: ${email}`, "", ...backupCodes, "", "Each code works once. Store offline."].join("\n"),
                      );
                      toast.success("Backup codes downloaded");
                    }}
                  >
                    <Download /> Download codes
                  </Button>
                </div>
                <div className="rounded-xl bg-warning-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-warning">
                  These codes are shown only once. If you lose your authenticator and these codes, use your recovery kit, which turns two-factor off.
                </div>
                <label htmlFor="backup-saved" className="flex cursor-pointer items-start gap-3">
                  <Checkbox id="backup-saved" checked={backupSaved} onCheckedChange={(v) => setBackupSaved(v === true)} className="mt-0.5" />
                  <span className="text-sm leading-snug text-foreground">I saved my backup codes somewhere safe.</span>
                </label>
              </div>
            )}
          </div>
          <DialogFooter>
            {mfaStep === "backup" ? (
              <Button type="button" onClick={closeSetup} disabled={!backupSaved}>Done</Button>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={closeSetup} disabled={setupBusy}>Cancel</Button>
                {mfaStep === "scan" && (
                  <Button type="submit" form="mfa-setup-form" disabled={setupBusy}>
                    {setupBusy ? (<><Loader2 className="animate-spin" /> Verifying…</>) : (<>Verify and turn on</>)}
                  </Button>
                )}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- MFA disable dialog ---------- */}
      <Dialog open={disableOpen} onOpenChange={(open) => !open && !disableBusy && setDisableOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Turn off two-factor authentication?</DialogTitle>
            <DialogDescription>
              Your password alone will be enough to sign in. Confirm with your password and a current authenticator or backup code.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={confirmDisableMfa} noValidate>
            <div className="space-y-4 px-5 py-2 sm:px-6">
              {disableError && (
                <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">{disableError}</div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="disable-password">Password</Label>
                <PasswordInput
                  id="disable-password"
                  autoComplete="current-password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  disabled={disableBusy}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="disable-code">Authenticator or backup code</Label>
                <Input
                  id="disable-code"
                  autoComplete="one-time-code"
                  placeholder="123456 or ABCD-EFGH-IJKL"
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  disabled={disableBusy}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDisableOpen(false)} disabled={disableBusy}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={disableBusy}>
                {disableBusy ? (<><Loader2 className="animate-spin" /> Turning off…</>) : (<><ShieldOff /> Turn off two-factor</>)}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ---------- Recovery dialog ---------- */}
      <Dialog open={recOpen} onOpenChange={(open) => !open && !recBusy && setRecOpen(false)}>
        <DialogContent>
          {recStep === "confirm" ? (
            <>
              <DialogHeader>
                <DialogTitle>Generate a new recovery code?</DialogTitle>
                <DialogDescription>
                  Your current recovery code will stop working immediately. Confirm your password to create and seal a new recovery bundle.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={generateNewRecovery} noValidate>
                <div className="space-y-4 px-5 py-2 sm:px-6">
                  {recError && (
                    <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">{recError}</div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="rec-password">Current password</Label>
                    <PasswordInput
                      id="rec-password"
                      autoComplete="current-password"
                      value={recPassword}
                      onChange={(e) => setRecPassword(e.target.value)}
                      disabled={recBusy}
                      autoFocus
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setRecOpen(false)} disabled={recBusy}>Cancel</Button>
                  <Button type="submit" disabled={recBusy}>
                    {recBusy ? (<><Loader2 className="animate-spin" /> Creating new code…</>) : (<><RefreshCw /> Generate new code</>)}
                  </Button>
                </DialogFooter>
              </form>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Your new recovery code</DialogTitle>
                <DialogDescription>
                  Save this code offline now. It will not be shown again, and your old code no longer works.
                </DialogDescription>
              </DialogHeader>
              <div className="overflow-y-auto px-5 py-2 sm:px-6">
                <div className="rounded-xl border border-border bg-muted/45 px-4 py-4">
                  <p className="break-words font-mono text-[17px] font-medium leading-[1.9] tracking-[0.08em] text-foreground sm:text-[19px]">
                    {recCode}
                  </p>
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <Button type="button" variant="outline" className="flex-1" onClick={() => void copy(recCode, "Recovery code copied", { sensitive: true })}>
                    <Copy /> Copy code
                  </Button>
                  <Button type="button" variant="outline" className="flex-1" onClick={downloadRecoveryKit}>
                    <Download /> Download kit
                  </Button>
                </div>
                <div className="mt-3 rounded-xl bg-warning-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-warning">
                  Anyone with this code can reset your password. Keep it offline and private.
                </div>
                <label htmlFor="rec-saved" className="mt-4 flex cursor-pointer items-start gap-3">
                  <Checkbox id="rec-saved" checked={recConfirmed} onCheckedChange={(v) => setRecConfirmed(v === true)} className="mt-0.5" />
                  <span className="text-sm leading-snug text-foreground">I saved the new recovery code somewhere safe.</span>
                </label>
              </div>
              <DialogFooter>
                <Button type="button" disabled={!recConfirmed} onClick={() => { setRecOpen(false); setRecCode(""); }}>
                  Done
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ---------- Export backup dialog ---------- */}
      <Dialog open={exportOpen} onOpenChange={(open) => !open && !exportBusy && setExportOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Export encrypted backup</DialogTitle>
            <DialogDescription>
              The file will hold {entries.length} credential{entries.length === 1 ? "" : "s"} and {notes.length} note{notes.length === 1 ? "" : "s"}, encrypted with a passphrase you choose.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={runExport} noValidate>
            <div className="space-y-4 px-5 py-2 sm:px-6">
              {exportError && (
                <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">{exportError}</div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="export-pass">Backup passphrase</Label>
                <PasswordInput
                  id="export-pass"
                  autoComplete="new-password"
                  placeholder="At least 10 characters"
                  value={exportPass}
                  onChange={(e) => setExportPass(e.target.value)}
                  disabled={exportBusy}
                  autoFocus
                />
                {exportPass && <PasswordStrength password={exportPass} />}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="export-confirm">Confirm backup passphrase</Label>
                <PasswordInput
                  id="export-confirm"
                  autoComplete="new-password"
                  value={exportConfirm}
                  onChange={(e) => setExportConfirm(e.target.value)}
                  disabled={exportBusy}
                />
              </div>
              <div className="rounded-xl bg-muted/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                This passphrase is separate from your account password. Store the file and passphrase in different
                places. Secure Keep cannot recover either one.
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setExportOpen(false)} disabled={exportBusy}>Cancel</Button>
              <Button type="submit" disabled={exportBusy}>
                {exportBusy ? (<><Loader2 className="animate-spin" /> Encrypting backup…</>) : (<><Download /> Download encrypted backup</>)}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ---------- Import backup dialog ---------- */}
      <Dialog open={importOpen} onOpenChange={(open) => !open && !importBusy && (setImportOpen(false), resetImport())}>
        <DialogContent>
          {importStep === "choose" ? (
            <>
              <DialogHeader>
                <DialogTitle>Import a backup</DialogTitle>
                <DialogDescription>
                  Choose a Secure Keep backup file and enter its passphrase. The file is decrypted only on this device, then every item is encrypted again with new keys.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={decryptImport} noValidate>
                <div className="space-y-4 px-5 py-2 sm:px-6">
                  {importError && (
                    <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">{importError}</div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="import-file">Backup file</Label>
                    <Input
                      key={fileInputKey}
                      id="import-file"
                      type="file"
                      accept=".hearth,.json,application/json"
                      onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                      disabled={importBusy}
                      className="h-auto py-2 text-[13px] file:mr-3 file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-[12.5px] file:font-medium file:text-secondary-foreground"
                    />
                    <FieldHint>Secure Keep backup files end in .hearth and are always encrypted.</FieldHint>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="import-pass">Backup passphrase</Label>
                    <PasswordInput
                      id="import-pass"
                      autoComplete="off"
                      value={importPass}
                      onChange={(e) => setImportPass(e.target.value)}
                      disabled={importBusy}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => { setImportOpen(false); resetImport(); }} disabled={importBusy}>Cancel</Button>
                  <Button type="submit" disabled={importBusy}>
                    {importBusy ? (<><Loader2 className="animate-spin" /> Decrypting…</>) : (<><Upload /> Decrypt and preview</>)}
                  </Button>
                </DialogFooter>
              </form>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Import this backup?</DialogTitle>
                <DialogDescription>
                  The backup opened correctly. Its items will be added to your vault in addition to your existing items. Nothing is overwritten.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 px-5 py-2 sm:px-6">
                {importData && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-border bg-background/40 px-4 py-3.5">
                      <p className="font-serif text-[28px] leading-none text-foreground">{importData.entries.length}</p>
                      <p className="mt-1.5 text-[12.5px] text-muted-foreground">credential{importData.entries.length === 1 ? "" : "s"}</p>
                    </div>
                    <div className="rounded-xl border border-border bg-background/40 px-4 py-3.5">
                      <p className="font-serif text-[28px] leading-none text-foreground">{importData.notes.length}</p>
                      <p className="mt-1.5 text-[12.5px] text-muted-foreground">secure note{importData.notes.length === 1 ? "" : "s"}</p>
                    </div>
                  </div>
                )}
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                  Backup created {importData ? new Date(importData.exportedAt).toLocaleString() : "—"}. Imported credentials are not shared automatically.
                </p>
                {importError && (
                  <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">{importError}</div>
                )}
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => { setImportStep("choose"); setImportData(null); setImportPass(""); }} disabled={importBusy}>Back</Button>
                <Button type="button" onClick={() => void confirmImport()} disabled={importBusy}>
                  {importBusy ? (<><Loader2 className="animate-spin" /> Encrypting and adding…</>) : (<><Upload /> Import {importData ? `${importData.entries.length + importData.notes.length}` : ""} items</>)}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ---------- Delete account dialog ---------- */}
      <Dialog open={deleteOpen} onOpenChange={(open) => !open && !deleteBusy && setDeleteOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <Trash2 className="h-[18px] w-[18px]" />
            </div>
            <DialogTitle>Delete your account permanently?</DialogTitle>
            <DialogDescription>
              This removes your vault credentials, secure notes, key envelopes, sessions, shares, and family membership.
              Other family members keep their own vaults. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={confirmDeleteAccount} noValidate>
            <div className="space-y-4 px-5 py-2 sm:px-6">
              {deleteError && (
                <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[13px] leading-relaxed text-foreground">{deleteError}</div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="delete-password">Your password</Label>
                <PasswordInput
                  id="delete-password"
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  disabled={deleteBusy}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="delete-confirm">Type DELETE to confirm</Label>
                <Input
                  id="delete-confirm"
                  autoComplete="off"
                  autoCapitalize="characters"
                  placeholder="DELETE"
                  value={deleteText}
                  onChange={(e) => setDeleteText(e.target.value)}
                  disabled={deleteBusy}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleteBusy}>Keep my account</Button>
              <Button type="submit" variant="destructive" disabled={deleteBusy || deleteText !== "DELETE" || !deletePassword}>
                {deleteBusy ? (<><Loader2 className="animate-spin" /> Deleting…</>) : (<><Trash2 /> Delete account permanently</>)}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
