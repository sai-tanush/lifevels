"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Check, ChevronDown, Monitor, Moon, Sun } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

export function ThemeMenu({ collapsed = false }: { collapsed?: boolean }) {
  const [mounted, setMounted] = React.useState(false);
  const { theme, setTheme } = useTheme();

  React.useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Change theme"
          title={collapsed ? "Theme" : undefined}
          className={cn(
            "flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text",
            collapsed && "w-8 justify-center px-0",
          )}
        >
          <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
            <Sun
              className="h-4 w-4 rotate-0 scale-100 transition-transform duration-150 ease-out dark:-rotate-90 dark:scale-0"
              strokeWidth={1.75}
            />
            <Moon
              className="absolute h-4 w-4 rotate-90 scale-0 transition-transform duration-150 ease-out dark:rotate-0 dark:scale-100"
              strokeWidth={1.75}
            />
          </span>
          {!collapsed ? (
            <>
              <span>Theme</span>
              <ChevronDown className="ml-auto h-3.5 w-3.5" strokeWidth={1.75} />
            </>
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-40">
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = mounted && theme === option.value;
          return (
            <DropdownMenuItem key={option.value} onSelect={() => setTheme(option.value)}>
              <Icon strokeWidth={1.75} />
              <span>{option.label}</span>
              <Check
                className={cn("ml-auto", active ? "opacity-100" : "opacity-0")}
                strokeWidth={1.75}
              />
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
