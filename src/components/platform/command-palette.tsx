"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import {
  ArrowLeft,
  Bell,
  Bot,
  Check,
  Database,
  Keyboard,
  Map,
  Monitor,
  Moon,
  Plug,
  Plus,
  Search,
  Sun,
  SunMoon,
} from "lucide-react";
import { navGroupsFor } from "@/components/lifeos/nav-items";
import { useViewTransitionNavigate } from "@/components/lifeos/view-transition";
import { openAgentPanel } from "@/components/agent/agent-panel-events";
import { NAV_SHORTCUTS, OPEN_SHORTCUTS_EVENT } from "@/components/lifeos/shortcuts";
import { START_TOUR_EVENT, tourForPath } from "@/lib/tours";
import { nextTheme } from "@/lib/theme";
import { TaskMiniForm, WinMiniForm } from "./quick-forms";

export const OPEN_PALETTE_EVENT = "planner:open-palette";

/** Opens the palette from any client component (sidebar/topbar trigger). */
export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
  }
}

type CreateMode = "list" | "task" | "win";

const EXTRA_PAGES = [
  {
    label: "Data & backups",
    href: "/settings/data",
    icon: Database,
    keywords: ["export", "json", "csv", "backup", "download"],
  },
  {
    label: "Integrations",
    href: "/settings/integrations",
    icon: Plug,
    keywords: ["google", "calendar", "connect"],
  },
  {
    label: "Notifications",
    href: "/settings/notifications",
    icon: Bell,
    keywords: ["push", "reminders", "habits", "journal", "quest"],
  },
];

const CREATE_ITEMS: Array<{
  value: string;
  label: string;
  hint: string;
  keywords: string[];
  inline?: CreateMode;
  href?: string;
  hunterOnly?: boolean;
}> = [
  {
    value: "Create task",
    label: "New task",
    hint: "Inline",
    keywords: ["add", "todo", "task"],
    inline: "task",
  },
  {
    value: "Create win",
    label: "New win",
    hint: "Inline",
    keywords: ["add", "achievement", "wins"],
    inline: "win",
  },
  {
    value: "Create expense",
    label: "Log expense",
    hint: "Finance",
    keywords: ["add", "spend", "money", "transaction", "rupees"],
    href: "/finance?new=1",
  },
  {
    value: "Create workout",
    label: "Log workout",
    hint: "Gym",
    keywords: ["add", "gym", "exercise", "hunter"],
    href: "/gym/log",
    hunterOnly: true,
  },
  {
    value: "Create tracker log",
    label: "Log tracker entry",
    hint: "Hobbies",
    keywords: ["add", "habit", "tracker", "badminton", "reading"],
    href: "/hobbies?new=1",
  },
  {
    value: "Log screen time",
    label: "Log screen time",
    hint: "Hobbies",
    keywords: ["screen", "time", "youtube", "instagram", "shorts", "reels", "wellbeing"],
    href: "/hobbies?screenTime=1",
  },
  {
    value: "Create study session",
    label: "Log study session",
    hint: "Learning",
    keywords: ["add", "study", "learning", "minutes"],
    href: "/learning?new=1",
  },
];

const THEME_ITEMS = [
  { value: "Theme light", label: "Light theme", mode: "light", icon: Sun },
  { value: "Theme dark", label: "Dark theme", mode: "dark", icon: Moon },
  { value: "Theme system", label: "System theme", mode: "system", icon: Monitor },
] as const;

const itemClass =
  "group flex min-h-11 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-[13px] text-text outline-none transition-colors duration-150 ease-out data-[selected=true]:bg-bg-muted data-[disabled=true]:opacity-50 [&_svg]:shrink-0 lg:min-h-9";
const groupClass =
  "[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-text-muted";

function RowEnterHint() {
  return (
    <kbd className="hidden shrink-0 rounded-[4px] border border-border px-1 py-0.5 font-mono text-[11px] leading-none text-text-muted group-data-[selected=true]:inline-block">
      ↵
    </kbd>
  );
}

export function CommandPalette({
  hunterEnabled = true,
  isOwner = false,
}: {
  hunterEnabled?: boolean;
  isOwner?: boolean;
}) {
  const navGroups = React.useMemo(() => navGroupsFor(hunterEnabled), [hunterEnabled]);
  const extraPages = React.useMemo(
    () =>
      EXTRA_PAGES.map((page) =>
        page.href === "/settings/data"
          ? { ...page, label: isOwner ? "Data & backups" : "Data" }
          : page,
      ),
    [isOwner],
  );
  const createItems = React.useMemo(
    () => CREATE_ITEMS.filter((item) => hunterEnabled || !item.hunterOnly),
    [hunterEnabled],
  );
  const navigate = useViewTransitionNavigate();
  const pathname = usePathname();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const pageTour = tourForPath(pathname);
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<CreateMode>("list");
  const [search, setSearch] = React.useState("");
  const [mounted, setMounted] = React.useState(false);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const openPalette = React.useCallback(() => {
    lastFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);

  const close = React.useCallback(() => {
    setOpen(false);
    setMode("list");
    setSearch("");
    const previous = lastFocusedRef.current;
    lastFocusedRef.current = null;
    if (previous) {
      window.setTimeout(() => previous.focus(), 0);
    }
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (open) close();
        else openPalette();
      }
    };
    const onOpenEvent = () => openPalette();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    };
  }, [close, open, openPalette]);

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (!next) {
        close();
      } else {
        setOpen(true);
      }
    },
    [close],
  );

  const go = React.useCallback(
    (href: string) => {
      close();
      navigate(href);
    },
    [close, navigate],
  );

  return (
    <Command.Dialog
      open={open}
      onOpenChange={handleOpenChange}
      label="Command menu"
      overlayClassName="overlay-panel fixed inset-0 z-50 bg-overlay"
      contentClassName="menu-surface command-dialog fixed left-1/2 top-[16vh] z-50 flex max-h-[min(640px,78dvh)] w-[calc(100vw-2rem)] max-w-[640px] -translate-x-1/2 flex-col overflow-hidden rounded-lg border border-border bg-bg text-text shadow-[var(--shadow-dialog)] max-md:inset-0 max-md:left-0 max-md:top-0 max-md:h-dvh max-md:max-h-none max-md:w-screen max-md:max-w-none max-md:translate-x-0 max-md:rounded-none max-md:border-0"
    >
      {mode === "list" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2.5 border-b border-border px-3.5 max-md:pt-[env(safe-area-inset-top)]">
            <Search
              className="h-4 w-4 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <Command.Input
              value={search}
              onValueChange={setSearch}
              placeholder="Search pages or run a command…"
              className="command-input h-11 w-full bg-transparent text-[14px] text-text outline-none placeholder:text-text-muted"
            />
            <kbd className="hidden shrink-0 rounded-[4px] border border-border px-1.5 py-0.5 font-mono text-[11px] text-text-muted sm:inline">
              esc
            </kbd>
          </div>
          <Command.List className="min-h-0 max-h-[min(440px,62vh)] flex-1 overflow-y-auto p-1.5 max-md:max-h-none">
            <Command.Empty className="py-8 text-center text-[13px] text-text-muted">
              No results.
            </Command.Empty>

            {navGroups.map((group, groupIndex) => (
              <Command.Group
                key={group.label ?? `nav-${groupIndex}`}
                heading={group.label ?? "Pages"}
                className={groupClass}
              >
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const shortcut = NAV_SHORTCUTS[item.href];
                  return (
                    <Command.Item
                      key={item.href}
                      value={item.label}
                      keywords={[item.href.replaceAll("/", " "), group.label ?? "pages"]}
                      onSelect={() => go(item.href)}
                      className={itemClass}
                    >
                      <Icon
                        className="h-4 w-4 text-text-muted"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {shortcut ? (
                        <kbd className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-border bg-bg-subtle px-1.5 py-0.5 font-mono text-[11px] leading-none text-text-muted">
                          {shortcut.join(" ")}
                        </kbd>
                      ) : (
                        <span className="ml-auto shrink-0 font-mono text-[11px] text-text-muted">
                          {item.href}
                        </span>
                      )}
                      <RowEnterHint />
                    </Command.Item>
                  );
                })}
              </Command.Group>
            ))}

            <Command.Group heading="Settings" className={groupClass}>
              {extraPages.map((page) => {
                const Icon = page.icon;
                return (
                  <Command.Item
                    key={page.href}
                    value={page.label}
                    keywords={[page.href.replaceAll("/", " "), ...page.keywords]}
                    onSelect={() => go(page.href)}
                    className={itemClass}
                  >
                    <Icon
                      className="h-4 w-4 text-text-muted"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{page.label}</span>
                    <span className="ml-auto shrink-0 font-mono text-[11px] text-text-muted">
                      {page.href}
                    </span>
                    <RowEnterHint />
                  </Command.Item>
                );
              })}
            </Command.Group>

            <div aria-hidden="true" className="my-1 h-px bg-border" />

            <Command.Group heading="Create" className={groupClass}>
              {createItems.map((item) => (
                <Command.Item
                  key={item.value}
                  value={item.value}
                  keywords={item.keywords}
                  onSelect={() => {
                    if (item.inline) {
                      setMode(item.inline);
                    } else if (item.href) {
                      go(item.href);
                    }
                  }}
                  className={itemClass}
                >
                  <Plus className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-text-muted">{item.hint}</span>
                  <RowEnterHint />
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group heading="Assistant" className={groupClass}>
              <Command.Item
                value="Ask Lifevels"
                keywords={["agent", "chat", "assistant", "ai", "ask", "lifevels"]}
                onSelect={() => {
                  close();
                  window.setTimeout(() => openAgentPanel(), 0);
                }}
                className={itemClass}
              >
                <Bot className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">Ask Lifevels</span>
                <kbd className="ml-auto inline-flex shrink-0 items-center rounded-[4px] border border-border bg-bg-subtle px-1.5 py-0.5 font-mono text-[11px] leading-none text-text-muted">
                  ⌘J
                </kbd>
                <RowEnterHint />
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Help" className={groupClass}>
              {pageTour ? (
                <Command.Item
                  value="Take a tour of this page"
                  keywords={["tour", "guide", "walkthrough", "help", "onboarding"]}
                  onSelect={() => {
                    close();
                    window.setTimeout(() => {
                      window.dispatchEvent(
                        new CustomEvent(START_TOUR_EVENT, { detail: { tourId: pageTour } }),
                      );
                    }, 0);
                  }}
                  className={itemClass}
                >
                  <Map className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">Take a tour of this page</span>
                  <RowEnterHint />
                </Command.Item>
              ) : null}
              <Command.Item
                value="Keyboard shortcuts"
                keywords={["keys", "shortcuts", "help", "?"]}
                onSelect={() => {
                  close();
                  window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT));
                }}
                className={itemClass}
              >
                <Keyboard
                  className="h-4 w-4 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">Keyboard shortcuts</span>
                <kbd className="ml-auto inline-flex shrink-0 items-center rounded-[4px] border border-border bg-bg-subtle px-1.5 py-0.5 font-mono text-[11px] leading-none text-text-muted">
                  ?
                </kbd>
                <RowEnterHint />
              </Command.Item>
            </Command.Group>

            <div aria-hidden="true" className="my-1 h-px bg-border" />

            <Command.Group heading="Theme" className={groupClass}>
              {THEME_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = mounted && theme === item.mode;
                return (
                  <Command.Item
                    key={item.value}
                    value={item.value}
                    keywords={["appearance", "toggle", "color"]}
                    onSelect={() => {
                      setTheme(item.mode);
                      close();
                    }}
                    className={itemClass}
                  >
                    <Icon
                      className="h-4 w-4 text-text-muted"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-2">
                      {active ? (
                        <Check
                          className="h-4 w-4 text-text-muted"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : null}
                      <RowEnterHint />
                    </span>
                  </Command.Item>
                );
              })}
              <Command.Item
                value="Toggle theme"
                keywords={["switch theme", "appearance", "toggle", "color", "dark", "light"]}
                onSelect={() => {
                  setTheme(
                    nextTheme(
                      resolvedTheme === "light" || resolvedTheme === "dark"
                        ? resolvedTheme
                        : undefined,
                    ),
                  );
                  close();
                }}
                className={itemClass}
              >
                <SunMoon
                  className="h-4 w-4 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">Switch theme</span>
                <span className="ml-auto flex shrink-0 items-center gap-2">
                  <RowEnterHint />
                </span>
              </Command.Item>
            </Command.Group>
          </Command.List>
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-3.5 py-2 text-[11px] text-text-muted max-md:pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
            <span>↑↓ to navigate · ↵ to open · ? shortcuts · esc</span>
          </div>
        </div>
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto p-4 max-md:pt-[calc(1rem+env(safe-area-inset-top))]"
          onKeyDown={(event) => {
            if (event.key !== "Escape") event.stopPropagation();
          }}
        >
          <div className="mb-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMode("list")}
              aria-label="Back to commands"
              className="-ml-1.5 flex h-11 w-11 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <span className="text-[16px] font-semibold tracking-[-0.02em] text-text">
              {mode === "task" ? "New task" : "New win"}
            </span>
          </div>
          {mode === "task" ? (
            <TaskMiniForm autoFocus onDone={close} onCancel={() => setMode("list")} />
          ) : (
            <WinMiniForm autoFocus onDone={close} onCancel={() => setMode("list")} />
          )}
        </div>
      )}
    </Command.Dialog>
  );
}
