import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Content column wrapper. Default max-width is 960px; analytics pages use `wide`
 * for 1200px. Horizontal padding lives in the app shell.
 */
function Page({
  children,
  wide = false,
  className,
}: {
  children: React.ReactNode;
  wide?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto w-full", wide ? "max-w-[1200px]" : "max-w-[960px]", className)}>
      {children}
    </div>
  );
}

export { Page };
