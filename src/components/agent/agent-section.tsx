import * as React from "react";
import { cn } from "@/lib/utils";

export function AgentSection({
  id,
  title,
  description,
  action,
  children,
  className,
}: {
  id: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      data-agent-section={id}
      className={cn(
        "scroll-mt-24 md:scroll-mt-32 rounded-lg border border-border bg-bg p-4 md:scroll-mt-20 md:p-5",
        className,
      )}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
            {title}
          </h2>
          {description ? (
            <p className="mt-0.5 text-pretty text-[13px] leading-relaxed text-text-muted">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0 text-[13px]">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}
