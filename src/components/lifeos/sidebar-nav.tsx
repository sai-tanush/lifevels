"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { openCommandPalette } from "@/components/platform/command-palette";
import { logoutAction } from "@/server/actions/auth";
import { cn } from "@/lib/utils";
import { NAV_GROUPS } from "./nav-items";
import { ThemeMenu } from "./theme-menu";

export function SidebarNav({
  collapsed = false,
  onNavigate,
  onToggleCollapse,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
}) {
  const pathname = usePathname();

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn("flex h-14 shrink-0 items-center px-4", collapsed && "justify-center px-0")}
      >
        <Link
          href="/dashboard"
          onClick={onNavigate}
          aria-label="Year Planner dashboard"
          className="flex min-w-0 items-center gap-2.5"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-text font-mono text-[10px] font-semibold leading-none text-bg">
            27
          </span>
          {!collapsed ? (
            <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-text">
              Year Planner
            </span>
          ) : null}
        </Link>
      </div>

      <div className={cn("shrink-0 px-2 pb-2", collapsed && "flex justify-center")}>
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            openCommandPalette();
          }}
          title={collapsed ? "Search (⌘K)" : undefined}
          aria-label="Search and commands"
          className={cn(
            "flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text md:h-8",
            collapsed && "w-8 justify-center px-0",
          )}
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {!collapsed ? (
            <>
              <span>Search</span>
              <kbd className="ml-auto rounded-[4px] border border-border px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
                ⌘K
              </kbd>
            </>
          ) : null}
        </button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label="Main">
        {NAV_GROUPS.map((group, groupIndex) => (
          <div key={group.label ?? `group-${groupIndex}`} className={cn(groupIndex > 0 && "mt-4")}>
            {group.label && !collapsed ? (
              <div className="mb-1 px-2 text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted/90">
                {group.label}
              </div>
            ) : null}
            {group.label && collapsed && groupIndex > 0 ? (
              <div className="mx-2 mb-2 h-px bg-border" aria-hidden="true" />
            ) : null}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] font-medium transition-colors duration-150 ease-out",
                        active
                          ? "bg-bg-muted text-text"
                          : "text-text-muted hover:bg-bg-muted hover:text-text",
                        item.special && "border border-border bg-bg text-text hover:bg-bg-muted",
                        item.special && active && "border-border bg-bg text-text",
                        collapsed && "justify-center px-0",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                      {!collapsed && item.special ? (
                        <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.1em] text-text-muted">
                          Hunter
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div
        className={cn(
          "shrink-0 space-y-0.5 border-t border-border p-2",
          collapsed && "flex flex-col items-center",
        )}
      >
        <ThemeMenu collapsed={collapsed} />
        <form action={logoutAction}>
          <button
            type="submit"
            title={collapsed ? "Sign out" : undefined}
            className={cn(
              "flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text",
              collapsed && "w-8 justify-center px-0",
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className={collapsed ? "sr-only" : undefined}>Sign out</span>
          </button>
        </form>
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text",
              collapsed && "w-8 justify-center px-0",
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            {!collapsed ? <span>Collapse</span> : null}
          </button>
        ) : null}
      </div>
    </div>
  );
}
