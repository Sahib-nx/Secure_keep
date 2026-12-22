import type { Metadata } from "next";
import { AuthGate } from "@/components/auth-gate";

export const metadata: Metadata = {
  title: "Your vault",
  robots: { index: false, follow: false },
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AuthGate>{children}</AuthGate>;
}
