import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  FileKey2,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Star,
  UsersRound,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Secure Keep — The private password manager for families",
  description:
    "A calm, mobile-first family password manager. Every person gets a private encrypted vault. Share selected logins with family, and keep the rest to yourself.",
};

function MiniCredential({
  mono,
  tone,
  name,
  user,
  starred = false,
}: {
  mono: string;
  tone: string;
  name: string;
  user: string;
  starred?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 shadow-[0_1px_2px_rgb(0_0_0/0.03)]">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[13px] font-semibold ${tone}`}>
        {mono}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold leading-tight text-foreground">{name}</p>
        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{user}</p>
      </div>
      {starred && <Star className="h-3.5 w-3.5 fill-accent text-accent" />}
      <Copy className="h-3.5 w-3.5 text-muted-foreground/70" />
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-dvh overflow-x-hidden bg-background">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex" aria-label="Landing navigation">
            <a href="#features" className="transition-colors hover:text-foreground">Features</a>
            <a href="#how-it-works" className="transition-colors hover:text-foreground">How it works</a>
            <a href="#security" className="transition-colors hover:text-foreground">Security</a>
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <ThemeToggle />
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/register">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative">
          <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[620px] overflow-hidden" aria-hidden="true">
            <div className="absolute -right-32 top-[-140px] h-[520px] w-[520px] rounded-full bg-accent-soft/70 blur-3xl" />
            <div className="absolute -left-40 top-[160px] h-[420px] w-[420px] rounded-full bg-primary/[0.07] blur-3xl" />
          </div>
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pb-20 sm:pt-16 lg:grid-cols-[1.04fr_0.96fr] lg:gap-8 lg:pb-24 lg:pt-20">
            <div className="animate-fade-up">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-3 py-1.5 text-[12px] font-medium text-muted-foreground shadow-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                Private by design. Shared by choice.
              </div>
              <h1 className="mt-6 font-serif text-[44px] font-normal leading-[1.02] tracking-[-0.03em] text-foreground sm:text-[58px] lg:text-[64px] xl:text-[72px]">
                Every key to family life,{" "}
                <span className="relative whitespace-nowrap italic text-primary">
                  kept close.
                  <svg className="absolute -bottom-1 left-0 h-2.5 w-full text-accent/60 sm:-bottom-2" viewBox="0 0 300 12" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M2 9C60 3 130 2 298 7" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>
              <p className="mt-6 max-w-[540px] text-[16px] leading-relaxed text-muted-foreground sm:text-[17px]">
                Secure Keep gives every person in your family their own encrypted vault. Share the streaming login, the
                Wi-Fi code, the insurance note. Keep everything else private, even from the family organizer.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button asChild size="lg" className="group h-12 text-[15px]">
                  <Link href="/register">
                    Create your family vault <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="h-12 text-[15px]">
                  <a href="#how-it-works">See how it works</a>
                </Button>
              </div>
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-muted-foreground">
                {["Encrypted on your device", "No separate master password", "Works beautifully on phones"].map((text) => (
                  <span key={text} className="inline-flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 text-success" strokeWidth={2.5} /> {text}
                  </span>
                ))}
              </div>
            </div>

            {/* Product visual */}
            <div className="relative mx-auto h-[500px] w-full max-w-[520px] animate-fade-up sm:h-[540px]" style={{ animationDelay: "120ms" }}>
              <div className="absolute left-1/2 top-1/2 h-[390px] w-[390px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-border/70 bg-card/40 sm:h-[440px] sm:w-[440px]" aria-hidden="true" />
              <div className="absolute left-1/2 top-1/2 h-[290px] w-[290px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-border bg-background/60 sm:h-[330px] sm:w-[330px]" aria-hidden="true" />

              <div className="absolute left-1/2 top-1/2 z-10 w-[248px] -translate-x-1/2 -translate-y-1/2 -rotate-[2deg] rounded-[2.2rem] border-[7px] border-[#16201c] bg-[#f7f5f0] p-0 shadow-float sm:w-[268px] dark:border-[#26302c]">
                <div className="rounded-[1.65rem] bg-[#f7f5f0] px-3.5 pb-3.5 pt-3 text-[#17211d]">
                  <div className="mx-auto mb-3 h-1 w-14 rounded-full bg-[#17211d]/15" />
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#b66d3a]">My Vault</p>
                      <p className="mt-0.5 text-[17px] font-semibold tracking-[-0.02em]">Good evening, Maya</p>
                    </div>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e2efe9] text-[11px] font-semibold text-[#1f5a48]">M</span>
                  </div>
                  <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#ded9cf] bg-[#fffefb] px-2.5 py-2 text-[11.5px] text-[#7a8580]">
                    <span className="h-3 w-3 rounded-full border border-[#7a8580]" /> Search your vault
                  </div>
                  <div className="mt-3 space-y-1.5">
                    <MiniCredential mono="N" tone="bg-[#e2efe9] text-[#1f5a48]" name="Northstar Bank" user="maya@example.com" starred />
                    <MiniCredential mono="S" tone="bg-[#f3e7da] text-[#8a5228]" name="Streamly" user="family@example.com" />
                    <MiniCredential mono="H" tone="bg-[#e5e8f4] text-[#3d4b7e]" name="Home Wi-Fi" user="Guest network" />
                  </div>
                  <div className="mt-3 grid grid-cols-5 gap-1 border-t border-[#e6e1d8] pt-2.5 text-center text-[8.5px] font-medium text-[#7a8580]">
                    <span className="text-[#174437]">● Home</span>
                    <span>Vault</span>
                    <span>Notes</span>
                    <span>Generate</span>
                    <span>Security</span>
                  </div>
                </div>
              </div>

              <div className="absolute left-[-48px] top-[48px] z-20 hidden w-[176px] rotate-[-4deg] rounded-2xl border border-border bg-card p-3.5 shadow-float xl:block">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <UsersRound className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[11.5px] font-semibold text-foreground">Shared with Leo</p>
                    <p className="text-[10.5px] text-muted-foreground">Streamly · only this item</p>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between rounded-lg bg-muted px-2.5 py-1.5 text-[10px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><LockKeyhole className="h-3 w-3" /> Key envelope</span>
                  <span className="font-medium text-success">Sealed</span>
                </div>
              </div>

              <div className="absolute bottom-[56px] right-0 z-20 w-[176px] rotate-[3deg] rounded-2xl border border-border bg-card p-3.5 shadow-float sm:right-[-8px] sm:w-[190px]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
                    <ShieldCheck className="h-4 w-4 text-success" /> Vault health
                  </span>
                  <span className="font-serif text-[24px] leading-none text-foreground">92</span>
                </div>
                <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full w-[92%] rounded-full bg-success" />
                </div>
                <p className="mt-2 text-[10.5px] leading-snug text-muted-foreground">Checked on this device. 0 weak passwords.</p>
              </div>

              <div className="absolute bottom-[8px] left-[4px] z-20 inline-flex rotate-[-2deg] items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-[11px] font-medium text-foreground shadow-float sm:left-[24px]">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-success text-white">
                  <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                </span>
                Saved successfully
              </div>
            </div>
          </div>
        </section>

        {/* Trust strip */}
        <section className="border-y border-border bg-card/60">
          <div className="mx-auto grid max-w-7xl gap-0 px-5 sm:grid-cols-3 sm:px-8">
            {[
              { icon: Fingerprint, title: "Only you hold the key", text: "Your password becomes an encryption key on your device. It never reaches the server." },
              { icon: LockKeyhole, title: "Zero plaintext storage", text: "Names, URLs, usernames, passwords, and notes are encrypted before they are saved." },
              { icon: UsersRound, title: "Sharing with a boundary", text: "Share one credential with one person. Revoke it and the item key is replaced." },
            ].map((item, i) => (
              <div key={item.title} className={`flex gap-3.5 py-6 sm:py-7 ${i > 0 ? "border-t border-border sm:border-l sm:border-t-0 sm:pl-6" : ""} ${i < 2 ? "sm:pr-6" : ""}`}>
                <item.icon className="mt-0.5 h-5 w-5 shrink-0 text-accent" strokeWidth={1.8} />
                <div>
                  <p className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">{item.title}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{item.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8 sm:py-24">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">Built for real family life</p>
            <h2 className="mt-3 font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-foreground sm:text-[46px]">
              A calmer way to keep the family&apos;s logins in order.
            </h2>
            <p className="mt-4 text-[15.5px] leading-relaxed text-muted-foreground">
              Not a shared spreadsheet. Not one password everyone knows. Each person gets a private vault, and
              sharing is a deliberate choice.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:grid-rows-2">
            <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-card sm:p-7 lg:row-span-2">
              <div>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <KeyRound className="h-[19px] w-[19px]" />
                </span>
                <h3 className="mt-5 font-serif text-[27px] leading-tight tracking-[-0.02em] text-foreground">
                  One private vault per person. Always.
                </h3>
                <p className="mt-3 text-[14.5px] leading-relaxed text-muted-foreground">
                  Adding a family member never opens anyone else&apos;s vault. The family owner has no master key and no
                  way to peek at your items.
                </p>
              </div>
              <div className="relative mt-8 rounded-2xl border border-border bg-background/70 p-4">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                  <LockKeyhole className="h-3.5 w-3.5" /> Private by default
                </div>
                <div className="mt-3 space-y-2">
                  <MiniCredential mono="P" tone="bg-[#e2efe9] text-[#1f5a48]" name="Passport renewal" user="Only visible to you" starred />
                  <MiniCredential mono="B" tone="bg-[#f1e4e8] text-[#7c3d52]" name="Brokerage login" user="Only visible to you" />
                  <MiniCredential mono="G" tone="bg-[#e5e8f4] text-[#3d4b7e]" name="Gift ideas" user="Only visible to you" />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-7">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <UsersRound className="h-[19px] w-[19px]" />
              </span>
              <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.015em] text-foreground">Share one login, not your whole life</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
                Pick a credential, pick a person. They get a sealed copy of that item&apos;s key. Revoking access replaces
                the key.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {["Streamly", "Home Wi-Fi", "Book club"].map((label) => (
                  <span key={label} className="rounded-full border border-border bg-background px-3 py-1 text-[12px] font-medium text-foreground">
                    {label}
                  </span>
                ))}
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
                <span className="rounded-full bg-primary/10 px-3 py-1 text-[12px] font-medium text-primary">Leo</span>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-7">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-success-soft text-success">
                <Sparkles className="h-[19px] w-[19px]" />
              </span>
              <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.015em] text-foreground">A security check that stays on your device</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
                Weak, reused, and aging passwords are found locally. Nothing is sent to a breach service or to us.
              </p>
              <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                {[
                  { n: "0", l: "Weak" },
                  { n: "1", l: "Reused" },
                  { n: "2", l: "Aging" },
                ].map((s) => (
                  <div key={s.l} className="rounded-xl border border-border bg-background py-2.5">
                    <p className="font-serif text-[22px] leading-none text-foreground">{s.n}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{s.l}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-7">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-foreground">
                <FileKey2 className="h-[19px] w-[19px]" />
              </span>
              <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.015em] text-foreground">A recovery kit you control</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
                No master password to memorize. Save a one-time recovery code offline. Forgot your password? The kit
                brings your vault back.
              </p>
              <div className="mt-5 rounded-xl border border-dashed border-border bg-background px-3.5 py-3 font-mono text-[12.5px] tracking-[0.08em] text-muted-foreground">
                K7M2QX · 9RTV4H · 2WPN8C · …
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-7">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck className="h-[19px] w-[19px]" />
              </span>
              <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.015em] text-foreground">More than passwords</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
                Generate strong passwords and passphrases, keep encrypted notes for recovery codes and documents, and
                export an encrypted backup any time.
              </p>
              <div className="mt-5 flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] text-muted-foreground">
                  <Eye className="h-3.5 w-3.5" /> 20 characters
                </span>
                <span className="rounded-lg bg-primary px-3 py-1.5 font-mono text-[12px] text-primary-foreground">vT7!mQ2#xL9@</span>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 border-y border-border bg-card/50">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-xl">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">Simple by default</p>
                <h2 className="mt-3 font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-foreground sm:text-[44px]">
                  Three steps. Then it just runs.
                </h2>
              </div>
              <Button asChild variant="outline" className="self-start sm:self-auto">
                <Link href="/register">Start now <ArrowRight /></Link>
              </Button>
            </div>
            <ol className="mt-12 grid gap-8 md:grid-cols-3 md:gap-6">
              {[
                {
                  n: "01",
                  title: "Create your account",
                  text: "Name, email, password. Your browser derives the keys and gives you a recovery kit to save. Then confirm your email.",
                },
                {
                  n: "02",
                  title: "Move your logins in",
                  text: "Add credentials, notes, and folders. Use the generator for anything weak or reused. Your vault unlocks with your password.",
                },
                {
                  n: "03",
                  title: "Invite family, share selectively",
                  text: "Create a family group and send an invite link. Each member joins with their own account and keeps their own vault.",
                },
              ].map((step, i) => (
                <li key={step.n} className="relative">
                  <div className="flex items-center gap-4">
                    <span className="font-serif text-[38px] leading-none text-accent">{step.n}</span>
                    {i < 2 && <span className="hidden h-px flex-1 bg-border md:block" aria-hidden="true" />}
                  </div>
                  <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.015em] text-foreground">{step.title}</h3>
                  <p className="mt-2 max-w-sm text-[14.5px] leading-relaxed text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Security */}
        <section id="security" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8 sm:py-24">
          <div className="relative overflow-hidden rounded-[28px] bg-[#11382e] px-6 py-10 text-[#f2f8f4] sm:px-10 sm:py-14 lg:px-16 lg:py-16">
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.12]"
              style={{
                backgroundImage:
                  "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
                backgroundSize: "48px 48px",
              }}
              aria-hidden="true"
            />
            <div className="pointer-events-none absolute -right-20 -top-28 h-[360px] w-[360px] rounded-full bg-[#c9804e]/25 blur-3xl" aria-hidden="true" />
            <div className="relative grid gap-10 lg:grid-cols-[1fr_0.9fr] lg:items-center">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f2c8a5]">Security, without the theatre</p>
                <h2 className="mt-4 max-w-[560px] font-serif text-[36px] leading-[1.06] tracking-[-0.025em] text-white sm:text-[46px]">
                  We cannot read your vault. That is the point.
                </h2>
                <p className="mt-5 max-w-[540px] text-[15px] leading-relaxed text-[#c6dbd0]">
                  Encryption happens before anything is sent. The server keeps ciphertext, sealed key envelopes, and
                  the small amount of metadata needed to sign you in and route shares. It never sees a password or an
                  item key.
                </p>
                <p className="mt-4 max-w-[540px] text-[13px] leading-relaxed text-[#a9c7b8]">
                  Honest limits: a compromised device, a malicious browser extension, or someone who knows your
                  password can read what you can read. No product is 100% secure. We design for the realistic risks and
                  document the rest.
                </p>
              </div>
              <div className="grid gap-3">
                {[
                  { t: "AES-256-GCM", d: "Authenticated encryption with a fresh random nonce for every write." },
                  { t: "Argon2id", d: "Memory-hard key derivation makes password guessing expensive." },
                  { t: "Per-item keys + rotation", d: "Revoking a share replaces the item key for future reads." },
                  { t: "Strict browser defenses", d: "Nonce-based CSP, HttpOnly cookies, Origin checks, and rate limits." },
                ].map((row) => (
                  <div key={row.t} className="flex gap-3.5 rounded-2xl border border-white/12 bg-white/[0.06] p-4 backdrop-blur-sm">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#c9804e]/25 text-[#f2c8a5]">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">{row.t}</p>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-[#b9d2c5]">{row.d}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8 sm:pb-24">
          <div className="flex flex-col items-center gap-6 text-center">
            <h2 className="max-w-[720px] font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-foreground sm:text-[48px]">
              Give every family member their own vault.
            </h2>
            <p className="max-w-[520px] text-[15.5px] leading-relaxed text-muted-foreground">
              Set up your account in under a minute. Save your recovery kit. Start moving the important logins out of
              the group chat.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="h-12 text-[15px]">
                <Link href="/register">Create your vault <ArrowRight /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 text-[15px]">
                <Link href="/login">Sign in</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card/50">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="hidden text-[12.5px] text-muted-foreground sm:inline">The private vault for families.</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-muted-foreground">
            <Link href="/login" className="transition-colors hover:text-foreground">Sign in</Link>
            <Link href="/register" className="transition-colors hover:text-foreground">Create account</Link>
            <a href="#security" className="transition-colors hover:text-foreground">Security</a>
            <span>© {new Date().getFullYear()} Secure Keep</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
