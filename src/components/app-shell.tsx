"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  FileText,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MonitorSmartphone,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { useVault } from "@/components/vault-provider";
import { Logo, LogoMark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { avatarTone, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; shortLabel?: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; exact?: boolean };
type NavGroup = { label: string; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/app", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { href: "/app/security", label: "Security Center", shortLabel: "Security", icon: ShieldCheck },
    ],
  },
  {
    label: "Vault",
    items: [
      { href: "/app/vault", label: "My Vault", shortLabel: "Vault", icon: KeyRound, exact: true },
      { href: "/app/shared-with-me", label: "Shared With Me", icon: Users },
      { href: "/app/shared-by-me", label: "Shared By Me", icon: Send },
      { href: "/app/notes", label: "Secure Notes", shortLabel: "Notes", icon: FileText },
      { href: "/app/generator", label: "Password Generator", shortLabel: "Generator", icon: Sparkles },
    ],
  },
  {
    label: "Family",
    items: [{ href: "/app/family", label: "Family Members", icon: UsersRound }],
  },
  {
    label: "Account",
    items: [
      { href: "/app/settings", label: "Account Settings", icon: Settings },
      { href: "/app/sessions", label: "Session Management", icon: MonitorSmartphone },
    ],
  },
];

const BOTTOM_NAV: NavItem[] = [
  { href: "/app", label: "Home", icon: LayoutDashboard, exact: true },
  { href: "/app/vault", label: "Vault", icon: KeyRound, exact: true },
  { href: "/app/notes", label: "Notes", icon: FileText },
  { href: "/app/generator", label: "Generator", icon: Sparkles },
  { href: "/app/security", label: "Security", icon: ShieldCheck },
];

function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function Avatar({ name, email, className }: { name: string; email: string; className?: string }) {
  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold",
        avatarTone(email),
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, lock, logout } = useAuth();
  const { error, refreshAll } = useVault();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const name = user?.name ?? "";
  const email = user?.email ?? "";

  const handleLock = () => {
    setMenuOpen(false);
    lock();
    toast.info("Vault locked", { description: "Enter your password to unlock it again." });
  };

  const handleLogout = async () => {
    setSigningOut(true);
    setMenuOpen(false);
    await logout();
    toast.success("Signed out");
    router.replace("/login");
  };

  const userMenu = (align: "start" | "end" | "center", side: "top" | "right" | "bottom") => (
    <DropdownMenuContent align={align} side={side} className="w-[230px]">
      <DropdownMenuLabel className="normal-case tracking-normal">
        <span className="block truncate text-[13px] font-semibold text-foreground">{name}</span>
        <span className="mt-0.5 block truncate text-[12px] font-normal text-muted-foreground">{email}</span>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem asChild>
        <Link href="/app/settings">
          <Settings /> Account settings
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link href="/app/sessions">
          <MonitorSmartphone /> Active sessions
        </Link>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={handleLock}>
        <Lock /> Lock vault
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={handleLogout} disabled={signingOut} className="text-destructive focus:text-destructive [&_svg]:text-destructive">
        <LogOut /> {signingOut ? "Signing out…" : "Sign out"}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <div className="min-h-dvh bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>

      {/* Desktop and tablet sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-border bg-card md:flex md:w-[76px] lg:w-[264px]">
        <div className="flex h-16 shrink-0 items-center justify-center lg:justify-start lg:px-6">
          <Logo href="/app" showWord={false} className="lg:hidden" />
          <Logo href="/app" className="hidden lg:inline-flex" />
        </div>
        <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4 pt-2 lg:px-4" aria-label="Main navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-5">
              <p className="mb-1.5 hidden px-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75 lg:block">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(pathname, item);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.label}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex h-11 items-center justify-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:justify-start",
                        active
                          ? "bg-primary/10 text-primary"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {active && (
                        <span className="absolute left-0 top-1/2 hidden h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary lg:block" />
                      )}
                      <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                      <span className="hidden truncate lg:inline">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="shrink-0 border-t border-border p-3 lg:p-4">
          <button
            type="button"
            onClick={handleLock}
            title="Lock vault"
            className="flex h-11 w-full items-center justify-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:justify-start"
          >
            <Lock className="h-[18px] w-[18px]" />
            <span className="hidden lg:inline">Lock vault</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="mt-1 flex h-12 w-full items-center justify-center gap-3 rounded-lg px-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:justify-start lg:px-2"
                aria-label="Account menu"
              >
                <Avatar name={name} email={email} />
                <span className="hidden min-w-0 flex-1 lg:block">
                  <span className="block truncate text-[13px] font-medium text-foreground">{name}</span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">{email}</span>
                </span>
                <ChevronDown className="hidden h-4 w-4 shrink-0 text-muted-foreground lg:block" />
              </button>
            </DropdownMenuTrigger>
            {userMenu("start", "top")}
          </DropdownMenu>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/90 px-2.5 backdrop-blur-md md:hidden">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Logo href="/app" markClassName="h-7 w-7" wordClassName="text-[21px]" />
        </div>
        <div className="flex items-center gap-0.5">
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Account menu"
              >
                <Avatar name={name} email={email} className="h-8 w-8 text-[12px]" />
              </button>
            </DropdownMenuTrigger>
            {userMenu("end", "bottom")}
          </DropdownMenu>
        </div>
      </header>

      {/* Mobile navigation sheet */}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent className="bg-card">
          <SheetTitle className="sr-only">Navigation menu</SheetTitle>
          <SheetDescription className="sr-only">Move between Secure Keep sections and manage your account.</SheetDescription>
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-4">
            <Logo href="/app" />
            <SheetClose asChild>
              <button
                type="button"
                className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </SheetClose>
          </div>
          <div className="border-b border-border px-4 py-4">
            <div className="flex items-center gap-3">
              <Avatar name={name} email={email} className="h-10 w-10" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{name}</p>
                <p className="truncate text-xs text-muted-foreground">{email}</p>
              </div>
            </div>
          </div>
          <nav className="no-scrollbar flex-1 overflow-y-auto px-3 py-3" aria-label="Mobile navigation">
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="mb-4">
                <p className="mb-1 px-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75">
                  {group.label}
                </p>
                {group.items.map((item) => {
                  const active = isActive(pathname, item);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-12 items-center gap-3 rounded-lg px-3 text-[15px] font-medium transition-colors",
                        active ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted",
                      )}
                    >
                      <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="shrink-0 space-y-1 border-t border-border p-3 safe-bottom">
            <button
              type="button"
              onClick={handleLock}
              className="flex h-12 w-full items-center gap-3 rounded-lg px-3 text-[15px] font-medium text-foreground hover:bg-muted"
            >
              <Lock className="h-5 w-5" /> Lock vault
            </button>
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="flex h-12 w-full items-center gap-3 rounded-lg px-3 text-[15px] font-medium text-destructive hover:bg-destructive/10 disabled:opacity-60"
            >
              {signingOut ? <Loader2 className="h-5 w-5 animate-spin" /> : <LogOut className="h-5 w-5" />}
              Sign out
            </button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Main content */}
      <main id="main-content" className="md:pl-[76px] lg:pl-[264px]">
        <div className="mx-auto w-full max-w-[1180px] px-4 pb-[calc(92px+env(safe-area-inset-bottom,0px))] pt-5 sm:px-6 md:pb-12 md:pt-8 lg:px-10">
          {error && (
            <div
              role="alert"
              className="mb-5 flex flex-col gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <span>{error}</span>
              </div>
              <Button variant="outline" size="sm" onClick={() => void refreshAll()}>
                Try again
              </Button>
            </div>
          )}
          {children}
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur-md safe-bottom md:hidden"
        aria-label="Primary"
      >
        <div className="grid h-[62px] grid-cols-5">
          {BOTTOM_NAV.map((item) => {
            const active = isActive(pathname, item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    active && "bg-primary/10",
                  )}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.3 : 1.8} />
                </span>
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Small brand detail for screen readers */}
      <span className="sr-only">
        <LogoMark /> Secure Keep family password manager
      </span>
    </div>
  );
}
