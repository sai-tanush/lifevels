"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  ChevronRight,
  ListChecks,
  Menu,
  Plus,
  Sun,
  Target,
  Wallet,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_GROUPS } from "./nav-items";
import { SidebarNav } from "./sidebar-nav";

const SIDEBAR_STORAGE_KEY = "planner:sidebar-collapsed";

function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [quickAddOpen, setQuickAddOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1");
    } catch {
      // ignore unavailable storage
    }
    setHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // ignore unavailable storage
    }
  }, [collapsed, hydrated]);

  React.useEffect(() => {
    setDrawerOpen(false);
    setQuickAddOpen(false);
  }, [pathname]);

  const overlayOpen = drawerOpen || quickAddOpen;
  React.useEffect(() => {
    if (!overlayOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        setQuickAddOpen(false);
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [overlayOpen]);

  return (
    <div className="min-h-dvh bg-bg text-text">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border bg-bg-subtle md:flex",
          hydrated && "transition-[width] duration-150 ease-out",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <SidebarNav
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((value) => !value)}
        />
      </aside>

      <div
        className={cn(
          "flex min-h-dvh min-w-0 flex-col",
          hydrated && "transition-[padding] duration-150 ease-out",
          collapsed ? "md:pl-16" : "md:pl-60",
        )}
      >
        <TopBar pathname={pathname} />
        <main className="flex-1 px-4 pb-28 pt-6 md:px-12 md:pb-16 md:pt-0 lg:px-24">
          {children}
        </main>
      </div>

      <MobileTabBar
        pathname={pathname}
        onMore={() => setDrawerOpen(true)}
        onAdd={() => setQuickAddOpen(true)}
      />

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setDrawerOpen(false)}
            className="overlay-panel absolute inset-0 bg-black/30"
          />
          <div className="drawer-panel absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col border-r border-border bg-bg-subtle">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-2 top-2.5 z-10 flex h-9 w-9 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <SidebarNav onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      ) : null}

      {quickAddOpen ? <QuickAddSheet onClose={() => setQuickAddOpen(false)} /> : null}
    </div>
  );
}

function TopBar({ pathname }: { pathname: string }) {
  const current = NAV_GROUPS.flatMap((group) => group.items).find((item) =>
    isActivePath(pathname, item.href),
  );
  const label = current?.label ?? "Year Planner";

  return (
    <div className="sticky top-0 z-20 hidden h-12 bg-bg md:block">
      <div className="flex h-full px-12 text-[12px] lg:px-24">
        <div className="mx-auto flex h-full w-full max-w-[960px] items-center gap-1.5">
          <Link
            href="/dashboard"
            className="text-text-muted transition-colors duration-150 ease-out hover:text-text"
          >
            Year Planner
          </Link>
          <ChevronRight
            className="h-3.5 w-3.5 text-text-muted/70"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="truncate font-medium text-text" aria-current="page">
            {label}
          </span>
        </div>
      </div>
    </div>
  );
}

function MobileTabBar({
  pathname,
  onMore,
  onAdd,
}: {
  pathname: string;
  onMore: () => void;
  onAdd: () => void;
}) {
  const todayActive = isActivePath(pathname, "/today");
  const goalsActive = isActivePath(pathname, "/goals");
  const analyticsActive = isActivePath(pathname, "/analytics");

  const tabClass = (active: boolean) =>
    cn(
      "flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors duration-150 ease-out",
      active ? "text-accent" : "text-text-muted hover:text-text",
    );

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-bg pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <Link
        href="/today"
        className={tabClass(todayActive)}
        aria-current={todayActive ? "page" : undefined}
      >
        <Sun className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        <span>Today</span>
      </Link>
      <Link
        href="/goals"
        className={tabClass(goalsActive)}
        aria-current={goalsActive ? "page" : undefined}
      >
        <Target className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        <span>Goals</span>
      </Link>
      <button type="button" onClick={onAdd} aria-label="Quick add" className={tabClass(false)}>
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-white">
          <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </span>
        <span>Add</span>
      </button>
      <Link
        href="/analytics"
        className={tabClass(analyticsActive)}
        aria-current={analyticsActive ? "page" : undefined}
      >
        <BarChart3 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        <span>Analytics</span>
      </Link>
      <button type="button" onClick={onMore} className={tabClass(false)} aria-label="More pages">
        <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        <span>More</span>
      </button>
    </nav>
  );
}

const QUICK_ADD_LINKS = [
  { label: "New task", href: "/tasks", icon: ListChecks },
  { label: "Log expense", href: "/finance", icon: Wallet },
  { label: "Log workout", href: "/gym", icon: Target },
  { label: "Add win", href: "/today", icon: Sun },
];

function QuickAddSheet({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Quick add"
    >
      <button
        type="button"
        aria-label="Close quick add"
        onClick={onClose}
        className="overlay-panel absolute inset-0 bg-black/30"
      />
      <div className="sheet-panel relative w-full rounded-t-lg border-t border-border bg-bg px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-text">Quick add</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add"
            className="flex h-9 w-9 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {QUICK_ADD_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.label}
                href={link.href}
                onClick={onClose}
                className="flex h-12 items-center gap-2.5 rounded-md border border-border bg-bg px-3 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-subtle"
              >
                <Icon className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                {link.label}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
