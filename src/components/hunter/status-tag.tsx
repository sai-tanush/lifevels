import * as React from "react";
import { cn } from "@/lib/utils";

export type StatusTagStatus = "active" | "cleared" | "failed";

const STATUS_STYLE: Record<
  StatusTagStatus,
  { color: string; border: string; bg: string; label: string }
> = {
  active: {
    color: "#7CC7FF",
    border: "rgba(63,169,255,0.55)",
    bg: "rgba(63,169,255,0.08)",
    label: "Active",
  },
  cleared: {
    color: "#F5C451",
    border: "rgba(245,196,81,0.6)",
    bg: "rgba(245,196,81,0.1)",
    label: "Cleared",
  },
  failed: {
    color: "#FF8A95",
    border: "rgba(255,77,94,0.6)",
    bg: "rgba(255,77,94,0.1)",
    label: "Failed",
  },
};

export function StatusTag({
  status,
  label,
  className,
}: {
  status: StatusTagStatus;
  label?: React.ReactNode;
  className?: string;
}) {
  const style = STATUS_STYLE[status];
  return (
    <span
      className={cn(
        "hunter-mono inline-flex h-7 shrink-0 items-center border px-2 text-[9.5px] tracking-[0.14em] uppercase",
        className,
      )}
      style={{
        color: style.color,
        borderColor: style.border,
        backgroundColor: style.bg,
        boxShadow: `inset 0 0 10px ${style.bg}`,
      }}
    >
      {label ?? style.label}
    </span>
  );
}
