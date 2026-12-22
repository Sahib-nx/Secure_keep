import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { RecoverForm } from "@/components/auth/recover-form";

export const metadata: Metadata = {
  title: "Recover your account",
  description: "Use your Secure Keep recovery kit to regain access to your vault.",
};

export default function RecoverPage() {
  return (
    <AuthShell
      quote="Forgot the password. Not the vault."
      asideText="Your recovery code unwraps a sealed copy of your vault key. Your items never need to be re-encrypted, and they never become readable to the server."
      points={[
        "Your recovery code is the only backup key",
        "The code never changes when you reset your password",
        "Reset signs out other devices and turns off two-factor for re-enrollment",
      ]}
    >
      <RecoverForm />
    </AuthShell>
  );
}
