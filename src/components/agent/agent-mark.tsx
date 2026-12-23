import * as React from "react";
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";

const MARK_SIZES = {
  xs: { box: "h-6 w-6 rounded-md", icon: "h-3.5 w-3.5" },
  sm: { box: "h-7 w-7 rounded-lg", icon: "h-4 w-4" },
  md: { box: "h-10 w-10 rounded-xl", icon: "h-5 w-5" },
} as const;

/** Decorative assistant mark used in the header, empty state and assistant turns. */
export function AgentMark({
  size = "sm",
  className,
}: {
  size?: keyof typeof MARK_SIZES;
  className?: string;
}) {
  const sizing = MARK_SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 select-none items-center justify-center bg-bg-muted text-text-muted",
        sizing.box,
        className,
      )}
    >
      <Bot className={sizing.icon} strokeWidth={1.75} />
    </span>
  );
}
