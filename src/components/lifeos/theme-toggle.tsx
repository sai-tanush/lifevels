"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { nextTheme, themeToggleLabel, type ResolvedTheme } from "@/lib/theme";

export function ThemeToggle({ className }: { className?: string }) {
  const [mounted, setMounted] = React.useState(false);
  const { resolvedTheme, setTheme } = useTheme();

  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <span
        aria-hidden="true"
        className={cn("inline-block h-11 w-11 shrink-0 lg:h-8 lg:w-8", className)}
      />
    );
  }

  const resolved: ResolvedTheme =
    resolvedTheme === "light" || resolvedTheme === "dark" ? resolvedTheme : undefined;
  const label = themeToggleLabel(resolved);
  const next = nextTheme(resolved);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => setTheme(next)}
      className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-8 lg:w-8",
        className,
      )}
    >
      <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
        <Sun
          className="h-4 w-4 rotate-90 scale-0 transition-transform duration-150 ease-out dark:rotate-0 dark:scale-100"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <Moon
          className="absolute h-4 w-4 rotate-0 scale-100 transition-transform duration-150 ease-out dark:-rotate-90 dark:scale-0"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </span>
    </button>
  );
}
