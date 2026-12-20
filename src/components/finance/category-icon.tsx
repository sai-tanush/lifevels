import { cn } from "@/lib/utils";
import { categoryVisual } from "./category-visuals";

const SIZES = {
  xs: { box: "h-5 w-5 rounded-[4px]", icon: "h-3 w-3" },
  sm: { box: "h-6 w-6 rounded-[5px]", icon: "h-3.5 w-3.5" },
  md: { box: "h-8 w-8 rounded-md", icon: "h-4 w-4" },
} as const;

/** Tinted category icon chip shared by transactions, budgets, filters and charts. */
export function CategoryIcon({
  name,
  icon,
  color,
  size = "sm",
  className,
}: {
  name?: string | null;
  icon?: string | null;
  color?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const visual = categoryVisual({ name, icon, color });
  const Icon = visual.Icon;
  const sizing = SIZES[size];
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center",
        sizing.box,
        className,
      )}
      style={{ backgroundColor: `color-mix(in srgb, ${visual.colorVar} 16%, transparent)` }}
      aria-hidden="true"
    >
      <Icon className={sizing.icon} strokeWidth={1.75} style={{ color: visual.colorVar }} />
    </span>
  );
}
