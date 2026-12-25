"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, PanelLeftClose, PanelLeftOpen, Search, ShieldCheck } from "lucide-react";
import { openCommandPalette } from "@/components/platform/command-palette";
import { SignOutForm } from "@/components/auth/sign-out-form";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand";
import { navGroupsFor } from "./nav-items";
import { ThemeMenu } from "./theme-menu";

type SidebarUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: "owner" | "member";
};

function userInitials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const raw = parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}` : (parts[0] ?? source).slice(0, 2);
  return raw.toUpperCase() || "?";
}

export function SidebarNav({
  collapsed = false,
  hunterEnabled = true,
  onNavigate,
  onToggleCollapse,
}: {
  collapsed?: boolean;
  hunterEnabled?: boolean;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
}) {
  const navGroups = React.useMemo(() => navGroupsFor(hunterEnabled), [hunterEnabled]);
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = React.useState<SidebarUser | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<SidebarUser>) : null))
      .then((value) => {
        if (active) setUser(value);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const prefetch = (href: string) => {
    router.prefetch(href);
  };

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn("flex h-14 shrink-0 items-center px-4", collapsed && "justify-center px-0")}
      >
        <Link
          href="/dashboard"
          onClick={onNavigate}
          onMouseEnter={() => prefetch("/dashboard")}
          onTouchStart={() => prefetch("/dashboard")}
          className="flex min-w-0 items-center gap-2.5"
        >
          <BrandMark />
          {!collapsed ? (
            <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-text">
              Lifevels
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
          aria-label={collapsed ? "Search and commands" : undefined}
          className={cn(
            "flex h-11 w-full items-center gap-2.5 rounded-md px-2 text-[13px] font-normal text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8",
            collapsed && "w-8 justify-center px-0",
          )}
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {!collapsed ? (
            <>
              <span className="sr-only">Search and commands</span>
              <span>Search</span>
              <kbd className="ml-auto rounded-[4px] border border-border px-1.5 py-0.5 font-mono text-[11px] text-text-muted">
                ⌘K
              </kbd>
            </>
          ) : null}
        </button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label="Main">
        {navGroups.map((group, groupIndex) => (
          <div key={group.label ?? `group-${groupIndex}`} className={cn(groupIndex > 0 && "mt-4")}>
            {group.label && !collapsed ? (
              <div className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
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
                      onMouseEnter={() => prefetch(item.href)}
                      onTouchStart={() => prefetch(item.href)}
                      onFocus={() => prefetch(item.href)}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-11 items-center gap-2.5 rounded-md px-2 text-[13px] font-normal transition-colors duration-150 ease-out lg:h-8",
                        active
                          ? "bg-bg-muted font-medium text-text"
                          : "text-text-muted hover:bg-bg-muted hover:text-text",
                        item.special && "border border-border bg-bg text-text hover:bg-bg-muted",
                        item.special && active && "border-border bg-bg font-medium text-text",
                        collapsed && "justify-center px-0",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                      {!collapsed && item.special ? (
                        <span
                          className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-hunter-accent"
                          aria-hidden="true"
                        />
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
          "shrink-0 border-t border-border p-2",
          collapsed ? "flex flex-col items-center gap-2" : "space-y-2",
        )}
      >
        {user ? (
          <div
            title={user.email}
            className={cn("flex min-w-0 items-center gap-2", collapsed ? "justify-center" : "px-1")}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-bg-muted text-[11px] font-medium text-text-muted">
              {user.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.image}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span aria-hidden="true">{userInitials(user.name, user.email)}</span>
              )}
            </span>
            {collapsed ? (
              <span className="sr-only">{user.email}</span>
            ) : (
              <span
                className="min-w-0 flex-1 truncate text-[12px] text-text-muted"
                title={user.email}
              >
                {user.email}
              </span>
            )}
          </div>
        ) : null}
        {user?.role === "owner" ? (
          <Link
            href="/admin"
            onClick={onNavigate}
            title={collapsed ? "Admin" : undefined}
            aria-label={collapsed ? "Admin" : undefined}
            className={cn(
              "flex h-11 items-center gap-2 rounded-md px-2 text-[13px] text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8",
              collapsed && "w-8 justify-center px-0",
            )}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {!collapsed ? <span>Admin</span> : null}
          </Link>
        ) : null}
        <div
          className={cn(
            "flex items-center gap-1",
            collapsed ? "flex-col" : "w-full justify-between",
          )}
        >
          <ThemeMenu />
          <SignOutForm className="flex">
            <button
              type="submit"
              title="Sign out"
              aria-label="Sign out"
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
            >
              <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </SignOutForm>
          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <PanelLeftClose
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
