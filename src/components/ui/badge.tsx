import * as React from "react";
import { cn } from "@/lib/utils";

function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex items-center gap-1 rounded-[4px] bg-bg-muted px-1.5 py-0.5 text-[11px] font-medium text-text-muted",
        className,
      )}
      {...props}
    />
  );
}

export { Badge };
