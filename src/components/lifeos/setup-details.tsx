import * as React from "react";
import { ChevronDown } from "lucide-react";

export function SetupDetails({
  title = "How to set this up",
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group rounded-md border border-border bg-bg-subtle">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-md px-3 py-2 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-9 [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-text-muted transition-transform duration-150 ease-out group-open:rotate-180"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-3 border-t border-border px-3 py-3 text-[13px] leading-relaxed text-text-muted">
        {children}
      </div>
    </details>
  );
}
