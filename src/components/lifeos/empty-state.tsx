import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  title,
  description,
  icon: Icon,
  action,
  className,
}: {
  /** One muted line, no illustrations. */
  title: string;
  /** Optional supporting line explaining the value of the empty list. */
  description?: string;
  icon?: LucideIcon;
  /** One primary action (button or link). */
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 py-2", className)}>
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-[13px] text-text-muted">
          {Icon ? (
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : null}
          <span>{title}</span>
        </p>
        {description ? (
          <p className={cn("mt-1 text-[13px] leading-relaxed text-text-muted", Icon && "pl-6")}>
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="flex items-center">{action}</div> : null}
    </div>
  );
}
