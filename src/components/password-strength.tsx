"use client";

import { ratePassword } from "@/lib/password/strength";
import { cn } from "@/lib/utils";

const BAR_COLORS = ["bg-destructive", "bg-destructive", "bg-warning", "bg-primary", "bg-success"];
const TEXT_COLORS = ["text-destructive", "text-destructive", "text-warning", "text-primary", "text-success"];

export function PasswordStrength({ password, compact = false }: { password: string; compact?: boolean }) {
  if (!password) return null;
  const rating = ratePassword(password);
  const bars = Math.max(1, rating.score + 1);
  return (
    <div className="space-y-1.5" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={cn("h-1.5 flex-1 rounded-full transition-colors duration-200", i < bars ? BAR_COLORS[rating.score] : "bg-muted")}
            />
          ))}
        </div>
        <span className={cn("shrink-0 text-[12px] font-medium", TEXT_COLORS[rating.score])}>{rating.label}</span>
      </div>
      {!compact && (
        <p className="text-[12.5px] leading-snug text-muted-foreground">
          {rating.warning ?? `About ${Math.round(rating.entropy)} bits of entropy. Long and unique is best.`}
        </p>
      )}
    </div>
  );
}
