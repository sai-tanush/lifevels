import * as React from "react";
import { cn } from "@/lib/utils";

export function StatChip({
  label,
  value,
  size = "md",
  align = "left",
  className,
  valueClassName,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  size?: "sm" | "md";
  align?: "left" | "center";
  className?: string;
  valueClassName?: string;
}) {
  return (
    <div
      className={cn(
        "min-w-0 border border-[#3FA9FF]/18 bg-[#05070F]/50",
        size === "sm" ? "px-2.5 py-2" : "px-3 py-2.5",
        align === "center" && "text-center",
        className,
      )}
    >
      <span className="hp-label block text-[9.5px]">{label}</span>
      <span
        className={cn(
          "hunter-mono mt-1 block truncate font-bold text-[#DCEBFF]",
          size === "sm" ? "text-[13px]" : "text-[15px]",
          valueClassName,
        )}
      >
        {value}
      </span>
    </div>
  );
}
