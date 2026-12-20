"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import {
  ArrowLeft,
  Bell,
  Check,
  Database,
  Monitor,
  Moon,
  Plug,
  Plus,
  Search,
  Sun,
} from "lucide-react";
import { NAV_GROUPS } from "@/components/lifeos/nav-items";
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
  },
  {
    value: "Create tracker log",
    label: "Log tracker entry",
    hint: "Hobbies",
    keywords: ["add", "habit", "tracker", "badminton", "reading"],
    href: "/hobbies?new=1",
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
  "flex min-h-9 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-[13px] text-text outline-none transition-colors duration-150 ease-out data-[selected=true]:bg-bg-muted data-[disabled=true]:opacity-50 [&_svg]:shrink-0";
const groupClass =
  "[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.06em] [&_[cmdk-group-heading]]:text-text-muted/90";

export function CommandPalette() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<CreateMode>("list");
  const [search, setSearch] = React.useState("");
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    };
  }, []);

  const close = React.useCallback(() => {
    setOpen(false);
    setMode("list");
    setSearch("");
  }, []);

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
      router.push(href);
    },
    [close, router],
  );

  return (
    <Command.Dialog
      open={open}
      onOpenChange={handleOpenChange}
      label="Command menu"
      overlayClassName="overlay-panel fixed inset-0 z-50 bg-black/30"
      contentClassName="menu-surface fixed left-1/2 top-[16vh] z-50 w-[calc(100vw-2rem)] max-w-[640px] -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-bg text-text shadow-[var(--shadow-dialog)]"
    >
      {mode === "list" ? (
        <div className="flex flex-col">
          <div className="flex items-center gap-2.5 border-b border-border px-3.5">
            <Search className="h-4 w-4 shrink-0 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
            <Command.Input
              value={search}
              onValueChange={setSearch}
              placeholder="Search pages or run a command…"
              className="h-11 w-full bg-transparent text-[14px] text-text outline-none placeholder:text-text-muted"
            />
            <kbd className="hidden shrink-0 rounded-[4px] border border-border px-1.5 py-0.5 font-mono text-[10px] text-text-muted sm:inline">
              esc
            </kbd>
          </div>
          <Command.List className="max-h-[min(440px,62vh)] overflow-y-auto p-1.5">
            <Command.Empty className="py-8 text-center text-[13px] text-text-muted">
              No results.
            </Command.Empty>

            {NAV_GROUPS.map((group, groupIndex) => (
              <Command.Group
                key={group.label ?? `nav-${groupIndex}`}
                heading={group.label ?? "Pages"}
                className={groupClass}
              >
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Command.Item
                      key={item.href}
                      value={item.label}
                      keywords={[item.href.replaceAll("/", " "), group.label ?? "pages"]}
                      onSelect={() => go(item.href)}
                      className={itemClass}
                    >
                      <Icon className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      <span className="shrink-0 font-mono text-[10px] text-text-muted/70">
                        {item.href}
                      </span>
                    </Command.Item>
                  );
                })}
              </Command.Group>
            ))}

            <Command.Group heading="Settings" className={groupClass}>
              {EXTRA_PAGES.map((page) => {
                const Icon = page.icon;
                return (
                  <Command.Item
                    key={page.href}
                    value={page.label}
                    keywords={[page.href.replaceAll("/", " "), ...page.keywords]}
                    onSelect={() => go(page.href)}
                    className={itemClass}
                  >
                    <Icon className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{page.label}</span>
                    <span className="shrink-0 font-mono text-[10px] text-text-muted/70">
                      {page.href}
                    </span>
                  </Command.Item>
                );
              })}
            </Command.Group>

            <Command.Separator className="my-1 h-px bg-border" />

            <Command.Group heading="Create" className={groupClass}>
              {CREATE_ITEMS.map((item) => (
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
                  <span className="shrink-0 text-[11px] text-text-muted">{item.hint}</span>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Separator className="my-1 h-px bg-border" />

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
                    <Icon className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {active ? (
                      <Check className="h-3.5 w-3.5 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                    ) : null}
                  </Command.Item>
                );
              })}
            </Command.Group>
          </Command.List>
        </div>
      ) : (
        <div className="p-4">
          <div className="mb-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMode("list")}
              aria-label="Back to commands"
              className="-ml-1.5 flex h-8 w-8 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <span className="text-[13px] font-semibold text-text">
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
