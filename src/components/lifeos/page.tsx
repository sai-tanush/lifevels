import * as React from "react";
import { cn } from "@/lib/utils";

export type PageWidth = "reading" | "default" | "wide" | "dashboard";

const WIDTH_CLASS: Record<PageWidth, string> = {
  reading: "max-w-[800px]",
  default: "max-w-[960px]",
  wide: "max-w-[1200px]",
  dashboard: "max-w-[1120px]",
};

/**
 * Content column wrapper. Default max-width is 960px; analytics pages use `wide`
 * for 1200px, document pages use `reading` for 800px and the dashboard uses 1120px.
 */
function Page({
  children,
  wide = false,
  width,
  className,
}: {
  children: React.ReactNode;
  wide?: boolean;
  width?: PageWidth;
  className?: string;
}) {
  const resolved = width ?? (wide ? "wide" : "default");
  return (
    <div className={cn("mx-auto w-full", WIDTH_CLASS[resolved], className)}>{children}</div>
  );
}

export { Page };
