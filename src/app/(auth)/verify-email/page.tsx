import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { VerifyEmailClient } from "@/components/auth/verify-email-client";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Confirm your email address for your Secure Keep account.",
  referrer: "no-referrer",
};

export default function VerifyEmailPage() {
  return (
    <AuthShell
      quote="One quick confirmation."
      asideText="Verifying your email keeps your account tied to an address you control. After this, you can unlock your vault and invite family members."
    >
      <VerifyEmailClient />
    </AuthShell>
  );
}
