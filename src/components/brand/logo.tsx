import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={cn("h-8 w-8 text-primary", className)}>
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path
        d="M16 6.2c-4.9 0-8.3 3.6-8.3 8.4 0 2.9 1.4 5.2 3.7 6.5v3c0 1.1.9 2 2 2h5.2c1.1 0 2-.9 2-2v-3c2.3-1.3 3.7-3.6 3.7-6.5 0-4.8-3.4-8.4-8.3-8.4Z"
        fill="var(--primary-foreground)"
      />
      <circle cx="16" cy="14.6" r="2.7" fill="currentColor" />
      <path d="M14.8 16.2h2.4l.7 5.3h-3.8l.7-5.3Z" fill="currentColor" />
    </svg>
  );
}

export function Logo({
  href = "/",
  className,
  markClassName,
  wordClassName,
  showWord = true,
}: {
  href?: string;
  className?: string;
  markClassName?: string;
  wordClassName?: string;
  showWord?: boolean;
}) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <LogoMark className={markClassName} />
      {showWord && (
        <span className={cn("font-serif text-[23px] font-medium leading-none tracking-[-0.015em] text-foreground", wordClassName)}>
          Secure Keep
        </span>
      )}
    </Link>
  );
}
