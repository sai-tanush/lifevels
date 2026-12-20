import * as React from "react";
import { cn } from "@/lib/utils";

export function Section({
  title,
  description,
  action,
  children,
  className,
  id,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={cn("border-t border-border py-8 first:border-t-0 first:pt-0", className)}
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-text">
            {title}
          </h2>
          {description ? <p className="mt-0.5 text-[13px] text-text-muted">{description}</p> : null}
        </div>
        {action ? <div className="shrink-0 text-[13px]">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}
