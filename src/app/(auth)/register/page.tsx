import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Create your private Secure Keep vault in under a minute.",
};

export default function RegisterPage() {
  return (
    <AuthShell
      quote="A private vault for every person at the table."
      asideText="Create your account first. Then invite family members when you are ready. Nobody else can open your vault, and you cannot open theirs."
      points={[
        "Your keys are created and wrapped on this device",
        "A one-time recovery kit protects you from a forgotten password",
        "Sharing is opt-in and can be revoked at any time",
      ]}
    >
      <RegisterForm />
    </AuthShell>
  );
}
