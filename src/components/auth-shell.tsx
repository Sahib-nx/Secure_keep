import * as React from "react";
import { Check, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";

export function AuthShell({
  children,
  quote = "The keys stay with you.",
  asideText = "Secure Keep encrypts every password on your device before it is saved. We store ciphertext and key envelopes, nothing we can read.",
  points = [
    "AES-256-GCM encryption on your device",
    "Argon2id key derivation from your password",
    "Separate envelopes for every shared item",
  ],
}: {
  children: React.ReactNode;
  quote?: string;
  asideText?: string;
  points?: string[];
}) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[1.04fr_0.96fr]">
      <div className="flex min-h-dvh flex-col px-5 py-4 sm:px-8 sm:py-5 lg:px-12 xl:px-16">
        <header className="flex items-center justify-between">
          <Logo href="/" />
          <ThemeToggle />
        </header>
        <main className="flex flex-1 items-center justify-center py-8 sm:py-10">
          <div className="w-full max-w-[430px] animate-fade-up">{children}</div>
        </main>
        <footer className="flex flex-col gap-1 pb-1 text-center text-[12px] text-muted-foreground sm:flex-row sm:justify-between sm:text-left">
          <span>© {new Date().getFullYear()} Secure Keep</span>
          <span className="inline-flex items-center justify-center gap-1.5 sm:justify-end">
            <ShieldCheck className="h-3.5 w-3.5" /> Encrypted before it leaves your device
          </span>
        </footer>
      </div>

      <aside className="relative hidden overflow-hidden bg-[#11382e] text-[#f2f8f4] lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
            backgroundSize: "52px 52px",
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-[#c9804e]/25 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-20 h-[380px] w-[380px] rounded-full bg-[#2e7a62]/40 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f2f8f4] text-[#11382e]">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#cfe5da]">
            Private by design · Shared by choice
          </span>
        </div>

        <div className="relative max-w-[520px]">
          <p className="font-serif text-[44px] font-normal leading-[1.05] tracking-[-0.025em] text-white xl:text-[54px]">
            {quote}
          </p>
          <p className="mt-6 max-w-[440px] text-[15px] leading-relaxed text-[#c6dbd0]">{asideText}</p>
          <ul className="mt-8 space-y-3.5">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-3 text-sm text-[#e4f0e9]">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#c9804e]/25 text-[#f2c8a5]">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative rounded-2xl border border-white/12 bg-white/[0.06] p-5 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f2f8f4] text-[#11382e]">
              <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                <rect x="3" y="10" width="18" height="11" rx="3" stroke="currentColor" strokeWidth="1.8" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="12" cy="15.5" r="1.4" fill="currentColor" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-medium text-white">Nothing here is readable by us</p>
              <p className="mt-0.5 text-[12.5px] text-[#b9d2c5]">
                No plaintext passwords, no master password, no back door.
              </p>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
