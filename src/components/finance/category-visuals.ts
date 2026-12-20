import { areaColorVar } from "@/lib/area-colors";
import { resolveIcon } from "@/lib/icons";
import type { LucideIcon } from "lucide-react";

export type CategoryVisual = {
  name: string;
  icon: string;
  color: string;
  colorVar: string;
  Icon: LucideIcon;
};

/**
 * Single source of truth for category icon + color defaults. Seeded and custom
 * categories carry their own icon/color; this map fills in consistent fallbacks
 * keyed by name when a row only has a name (e.g. chart legends, uncategorized).
 */
export const CATEGORY_VISUALS: Record<string, { icon: string; color: string }> = {
  salary: { icon: "banknote", color: "green" },
  freelance: { icon: "laptop", color: "blue" },
  interest: { icon: "percent", color: "yellow" },
  rent: { icon: "home", color: "orange" },
  food: { icon: "utensils", color: "red" },
  groceries: { icon: "shopping-basket", color: "green" },
  transport: { icon: "car", color: "blue" },
  shopping: { icon: "shopping-bag", color: "pink" },
  "bills & utilities": { icon: "receipt", color: "yellow" },
  subscriptions: { icon: "repeat", color: "purple" },
  health: { icon: "heart-pulse", color: "red" },
  education: { icon: "graduation-cap", color: "blue" },
  travel: { icon: "plane", color: "orange" },
  entertainment: { icon: "clapperboard", color: "pink" },
  "investments/sip": { icon: "trending-up", color: "green" },
  gifts: { icon: "gift", color: "purple" },
  other: { icon: "circle", color: "gray" },
  uncategorized: { icon: "circle", color: "gray" },
};

export const UNCATEGORIZED_VISUAL = CATEGORY_VISUALS.uncategorized;

export function categoryVisual(input?: {
  name?: string | null;
  icon?: string | null;
  color?: string | null;
} | null): CategoryVisual {
  const name = input?.name?.trim() || "Uncategorized";
  const fallback =
    CATEGORY_VISUALS[name.toLowerCase()] ??
    (input?.color ? undefined : UNCATEGORIZED_VISUAL);
  const icon = input?.icon || fallback?.icon || "circle";
  const color = input?.color || fallback?.color || "gray";
  return {
    name,
    icon,
    color,
    colorVar: areaColorVar(color),
    Icon: resolveIcon(icon),
  };
}
