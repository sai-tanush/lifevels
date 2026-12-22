"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, Bot, ChevronRight, Menu, Plus, Search, Sun, Target, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";
import { AgentLauncher } from "@/components/agent/agent-launcher";
import { openAgentPanel } from "@/components/agent/agent-panel-events";
import { CommandPalette, openCommandPalette } from "@/components/platform/command-palette";
import { QuickAddSheet } from "@/components/platform/quick-add-sheet";
import { NAV_GROUPS } from "./nav-items";
import { SidebarNav } from "./sidebar-nav";
import { KeyboardShortcuts } from "./keyboard-shortcuts";
import { ThemeToggle } from "./theme-toggle";
import { ToastProvider } from "./toast";
import { supportsViewTransitions, useViewTransitionNavigate } from "./view-transition";

const SIDEBAR_STORAGE_KEY = "planner:sidebar-collapsed";

function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  hunterEnabled = true,
  pendingAgentCount = 0,
}: {
  children: React.ReactNode;
  hunterEnabled?: boolean;
  pendingAgentCount?: number;
}) {
  const pathname = usePathname();
  const navigate = useViewTransitionNavigate();
  const [viewTransitionsEnabled, setViewTransitionsEnabled] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [quickAddOpen, setQuickAddOpen] = React.useState(false);
  const [tabBarHidden, setTabBarHidden] = React.useState(false);
  const lastScrollY = React.useRef(0);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1");
    } catch {
      // ignore unavailable storage
    }
    setHydrated(true);
    setViewTransitionsEnabled(
      supportsViewTransitions() && !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  }, []);

  React.useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.hasAttribute("data-no-view-transition")) return;
      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/") || href.startsWith("//")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname.startsWith("/api/")) return;
      event.preventDefault();
      navigate(`${url.pathname}${url.search}${url.hash}`);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [navigate]);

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

  React.useEffect(() => {
    lastScrollY.current = window.scrollY;
    setTabBarHidden(false);
  }, [pathname]);

  React.useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const currentY = Math.max(0, window.scrollY);
        if (currentY < 64) {
          setTabBarHidden(false);
          lastScrollY.current = currentY;
          return;
        }
        if (currentY > lastScrollY.current + 6) {
          setTabBarHidden(true);
          lastScrollY.current = currentY;
        } else if (currentY < lastScrollY.current - 6) {
          setTabBarHidden(false);
          lastScrollY.current = currentY;
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const rememberFocus = () => {
    lastFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };

  const restoreFocus = (event: Event) => {
    event.preventDefault();
    lastFocusedRef.current?.focus();
  };

  return (
    <ToastProvider>
      <div className="lifeos-shell min-h-dvh overscroll-y-none bg-bg pt-[env(safe-area-inset-top)] text-text">
        <aside
          aria-label="Primary sidebar"
          className={cn(
            "fixed bottom-0 left-0 top-[env(safe-area-inset-top)] z-30 hidden flex-col border-r border-border bg-bg-subtle md:flex",
            hydrated && "transition-[width] duration-150 ease-out",
            collapsed ? "w-16" : "w-60",
          )}
        >
          <SidebarNav
            collapsed={collapsed}
            hunterEnabled={hunterEnabled}
            onToggleCollapse={() => setCollapsed((value) => !value)}
          />
        </aside>

        <div
          className={cn(
            "flex min-h-[calc(100dvh-env(safe-area-inset-top))] min-w-0 flex-col",
            hydrated && "transition-[padding] duration-150 ease-out",
            collapsed ? "md:pl-16" : "md:pl-60",
          )}
        >
          <TopBar pathname={pathname} pendingAgentCount={pendingAgentCount} />
          <main className="lifeos-main @container flex-1 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6 md:px-12 md:pb-16 md:pt-0 lg:px-24">
            <div
              key={pathname}
              data-route-key={pathname}
              className={viewTransitionsEnabled ? undefined : "page-enter"}
            >
              {children}
            </div>
          </main>
        </div>

        <MobileTabBar
          pathname={pathname}
          hidden={tabBarHidden}
          onMore={() => {
            rememberFocus();
            setDrawerOpen(true);
          }}
          onAdd={() => setQuickAddOpen(true)}
        />

        <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
          <Dialog.Portal>
            <Dialog.Overlay className="overlay-panel fixed inset-0 z-50 bg-overlay md:hidden" />
            <Dialog.Content
              onCloseAutoFocus={restoreFocus}
              className="drawer-panel fixed bottom-0 left-0 top-[env(safe-area-inset-top)] z-50 flex w-[280px] max-w-[85vw] flex-col border-r border-border bg-bg-subtle outline-none md:hidden"
            >
              <Dialog.Title className="sr-only">Navigation</Dialog.Title>
              <Dialog.Description className="sr-only">Jump to a page.</Dialog.Description>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close navigation"
                  className="absolute right-2 top-2.5 z-10 flex h-11 w-11 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </Dialog.Close>
              <SidebarNav hunterEnabled={hunterEnabled} onNavigate={() => setDrawerOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        <QuickAddSheet
          open={quickAddOpen}
          hunterEnabled={hunterEnabled}
          onClose={() => setQuickAddOpen(false)}
        />
        <CommandPalette hunterEnabled={hunterEnabled} />
        <AgentLauncher />
        <KeyboardShortcuts />
      </div>
    </ToastProvider>
  );
}

function TopBar({ pathname, pendingAgentCount }: { pathname: string; pendingAgentCount: number }) {
  const router = useRouter();
  const current = NAV_GROUPS.flatMap((group) => group.items).find((item) =>
    isActivePath(pathname, item.href),
  );
  const label = current?.label ?? "Planvell";
  const pendingBadge = pendingAgentCount > 99 ? "99+" : String(pendingAgentCount);
  const launcherName =
    pendingAgentCount > 0 ? `Ask Planvell, ${pendingBadge} waiting for you` : "Ask Planvell";
  const launcherTitle =
    pendingAgentCount > 0 ? `Ask Planvell — ${pendingBadge} waiting for you` : "Ask Planvell";

  return (
    <header className="lifeos-topbar sticky top-0 z-20 h-12 border-b border-border bg-bg md:border-0">
      <div className="flex h-full px-4 md:px-12 lg:px-24">
        <div className="mx-auto flex h-full w-full min-w-0 max-w-[960px] items-center gap-1.5">
          <Link
            href="/dashboard"
            onMouseEnter={() => router.prefetch("/dashboard")}
            onTouchStart={() => router.prefetch("/dashboard")}
            className="shrink-0 text-text-muted transition-colors duration-150 ease-out hover:text-text"
          >
            Planvell
          </Link>
          <ChevronRight
            className="h-4 w-4 shrink-0 text-text-muted/70"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="min-w-0 truncate font-medium text-text" aria-current="page">
            {label}
          </span>
          <div className="ms-auto flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={openAgentPanel}
              data-agent-launcher=""
              aria-label={launcherName}
              title={launcherTitle}
              className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-8"
            >
              <Bot className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden xl:inline">Ask Planvell</span>
              {pendingAgentCount > 0 ? (
                <>
                  {" "}
                  <span
                    data-testid="agent-pending-badge"
                    aria-hidden="true"
                    className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-solid px-1 text-[11px] font-semibold tabular-nums leading-none text-on-accent"
                  >
                    {pendingBadge}
                  </span>
                </>
              ) : null}
            </button>
            <ThemeToggle />
            <button
              type="button"
              onClick={openCommandPalette}
              className="flex h-11 items-center gap-1.5 rounded-md px-2 text-[12px] text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-8 lg:gap-2"
            >
              <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">Search and commands</span>
              <span className="hidden lg:inline">Search</span>
              <kbd className="rounded-[4px] border border-border px-1.5 py-0.5 font-mono text-[11px] text-text-muted">
                ⌘K
              </kbd>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

function MobileTabBar({
  pathname,
  hidden,
  onMore,
  onAdd,
}: {
  pathname: string;
  hidden: boolean;
  onMore: () => void;
  onAdd: () => void;
}) {
  const router = useRouter();
  const todayActive = isActivePath(pathname, "/daily");
  const goalsActive = isActivePath(pathname, "/goals");
  const analyticsActive = isActivePath(pathname, "/analytics");

  const tabClass = (active: boolean) =>
    cn(
      "flex min-w-0 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors duration-150 ease-out",
      active ? "font-semibold text-accent-text" : "font-medium text-text-muted hover:text-text",
    );

  return (
    <nav
      aria-label="Primary"
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 grid h-[calc(64px+env(safe-area-inset-bottom))] grid-cols-5 items-stretch border-t border-border bg-bg pb-[env(safe-area-inset-bottom)] transition-transform duration-200 ease-out supports-[backdrop-filter]:bg-bg/85 supports-[backdrop-filter]:backdrop-blur-xl md:hidden",
        hidden && "translate-y-[calc(100%+16px)]",
      )}
    >
      <Link
        href="/daily"
        onMouseEnter={() => router.prefetch("/daily")}
        onTouchStart={() => router.prefetch("/daily")}
        className={tabClass(todayActive)}
        aria-current={todayActive ? "page" : undefined}
      >
        <Sun
          className="h-[18px] w-[18px]"
          strokeWidth={todayActive ? 2 : 1.75}
          aria-hidden="true"
        />
        <span>Today</span>
      </Link>
      <Link
        href="/goals"
        onMouseEnter={() => router.prefetch("/goals")}
        onTouchStart={() => router.prefetch("/goals")}
        className={tabClass(goalsActive)}
        aria-current={goalsActive ? "page" : undefined}
      >
        <Target
          className="h-[18px] w-[18px]"
          strokeWidth={goalsActive ? 2 : 1.75}
          aria-hidden="true"
        />
        <span>Goals</span>
      </Link>
      <button
        type="button"
        onClick={onAdd}
        aria-label="Quick add"
        className="flex items-center justify-center"
      >
        <span className="-translate-y-4 flex h-12 w-12 items-center justify-center rounded-full bg-accent-solid text-on-accent transition-transform duration-150 ease-out active:scale-95">
          <Plus className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
        </span>
      </button>
      <Link
        href="/analytics"
        onMouseEnter={() => router.prefetch("/analytics")}
        onTouchStart={() => router.prefetch("/analytics")}
        className={tabClass(analyticsActive)}
        aria-current={analyticsActive ? "page" : undefined}
      >
        <BarChart3
          className="h-[18px] w-[18px]"
          strokeWidth={analyticsActive ? 2 : 1.75}
          aria-hidden="true"
        />
        <span>Analytics</span>
      </Link>
      <button type="button" onClick={onMore} className={tabClass(false)} aria-label="More pages">
        <Menu className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        <span>More</span>
      </button>
    </nav>
  );
}
