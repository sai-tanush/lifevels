import * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Matches PageHeader: optional icon, title + description, optional action buttons. */
export function HeaderSkeleton({
  icon = true,
  actions = false,
  titleClass = "w-40",
}: {
  icon?: boolean;
  actions?: boolean | "two";
  titleClass?: string;
}) {
  return (
    <div className="mb-6 md:mb-8">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {icon ? <Skeleton className="mb-3 h-7 w-7 md:h-10 md:w-10" /> : null}
          <Skeleton className={cn("h-7 max-w-full rounded-md md:h-8", titleClass)} />
          <Skeleton className="mt-2 h-4 w-64 max-w-full" />
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-md md:h-8" />
            {actions === "two" ? <Skeleton className="h-9 w-24 rounded-md md:h-8" /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Matches Section spacing and heading (16/600 title, 13 muted description). */
export function SectionSkeleton({
  titleClass = "w-24",
  description = true,
  action = false,
  className,
  children,
}: {
  titleClass?: string;
  description?: boolean;
  action?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("pb-8 md:pb-12 last:pb-0", className)}>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <Skeleton className={cn("h-4", titleClass)} />
          {description ? <Skeleton className="mt-1.5 h-3 w-44 max-w-full" /> : null}
        </div>
        {action ? <Skeleton className="h-3.5 w-16 shrink-0" /> : null}
      </div>
      {children}
    </section>
  );
}

const ROW_WIDTHS = [
  "w-full max-w-[440px]",
  "w-[78%] max-w-[340px]",
  "w-[56%] max-w-[260px]",
];

/** Mirrors a list of rows: optional leading checkbox/icon, primary line, subtitle, trailing value. */
export function RowsSkeleton({
  rows = 3,
  leading = false,
  leadingShape = "circle",
  subtitle = true,
  trailing = false,
  widths,
  className,
}: {
  rows?: number;
  leading?: boolean;
  leadingShape?: "circle" | "square";
  subtitle?: boolean;
  trailing?: boolean;
  widths?: string[];
  className?: string;
}) {
  const rowWidths = widths ?? ROW_WIDTHS;
  return (
    <div className={cn("divide-y divide-border/70", className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 py-3">
          {leading ? (
            <Skeleton
              className={cn(
                "h-4 w-4 shrink-0",
                leadingShape === "circle" ? "rounded-full" : "rounded-[4px]",
              )}
            />
          ) : null}
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className={cn("h-3.5", rowWidths[index % rowWidths.length])} />
            {subtitle ? <Skeleton className="h-3 w-24 max-w-full" /> : null}
          </div>
          {trailing ? <Skeleton className="h-3 w-10 shrink-0" /> : null}
        </div>
      ))}
    </div>
  );
}

/** Mirrors a label + control + optional hint form field. */
export function FieldSkeleton({
  labelClass = "w-20",
  controlClass = "h-11 md:h-9",
  hint = true,
  className,
}: {
  labelClass?: string;
  controlClass?: string;
  hint?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Skeleton className={cn("h-3", labelClass)} />
      <Skeleton className={cn("w-full rounded-md", controlClass)} />
      {hint ? <Skeleton className="h-3 w-48 max-w-full" /> : null}
    </div>
  );
}
