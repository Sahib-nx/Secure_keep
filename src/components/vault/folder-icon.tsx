"use client";

import {
  Briefcase,
  CreditCard,
  Folder,
  Gamepad2,
  Globe,
  GraduationCap,
  Heart,
  Home,
  KeyRound,
  ShoppingBag,
  Star,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { FolderIconId } from "@/lib/constants";
import { normalizeFolderIcon } from "@/lib/folders";

const ICONS: Record<FolderIconId, LucideIcon> = {
  folder: Folder,
  briefcase: Briefcase,
  users: Users,
  "credit-card": CreditCard,
  "shopping-bag": ShoppingBag,
  "graduation-cap": GraduationCap,
  "gamepad-2": Gamepad2,
  heart: Heart,
  globe: Globe,
  key: KeyRound,
  star: Star,
  home: Home,
};

/** Shows the icon for an encrypted folder icon key. Unknown keys fall back to a folder. */
export function FolderIconView({ icon, className }: { icon: string; className?: string }) {
  const Icon = ICONS[normalizeFolderIcon(icon)];
  return <Icon className={className} aria-hidden="true" />;
}
