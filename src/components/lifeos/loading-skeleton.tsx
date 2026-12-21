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
          <Skeleton className={cn("h-7 max-w-full rounded-md lg:h-8", titleClass)} />
          <Skeleton className="mt-2 h-4 w-64 max-w-full" />
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-md lg:h-8" />
            {actions === "two" ? <Skeleton className="h-9 w-24 rounded-md lg:h-8" /> : null}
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

/** Mirrors a label + control + optional hint form field. */
export function FieldSkeleton({
  labelClass = "w-20",
  controlClass = "h-11 lg:h-9",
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
