import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({
  icon: Icon,
  title,
  description,
  actions,
  meta,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** Property rows rendered under the title, Notion-style. */
  meta?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("mb-6 md:mb-8", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {Icon ? (
            <Icon
              className="mb-3 h-7 w-7 text-text-muted md:h-10 md:w-10"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          ) : null}
          <h1 className="text-[24px] font-semibold leading-[1.15] tracking-[-0.02em] text-text md:text-[30px]">
            {title}
          </h1>
          {description ? (
            <p className="mt-1.5 line-clamp-2 max-w-[600px] text-[14px] leading-relaxed text-text-muted md:line-clamp-none">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {meta ? <div className="mt-4 space-y-1 md:mt-5">{meta}</div> : null}
    </header>
  );
}

export function PropertyRow({
  icon: Icon,
  label,
  children,
  className,
}: {
  icon?: LucideIcon;
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]", className)}
    >
      <span className="flex w-[136px] shrink-0 items-center gap-2 text-text-muted">
        {Icon ? <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" /> : null}
        <span>{label}</span>
      </span>
      <div className="min-w-0 flex-1 text-text">{children}</div>
    </div>
  );
}
