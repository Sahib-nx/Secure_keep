import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Unlock your private Secure Keep vault.",
};

export default function LoginPage() {
  return (
    <AuthShell
      quote="Welcome back to your own vault."
      asideText="Signing in does two separate things: it proves who you are to the server, and it unlocks your encrypted vault on this device. Neither half reveals the other."
    >
      <LoginForm />
    </AuthShell>
  );
}
