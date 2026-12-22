"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { todayISO } from "@/lib/dates";
import { useViewTransitionNavigate } from "./view-transition";
import {
  ACTION_SHORTCUT_ROWS,
  FOCUS_QUICK_ADD_EVENT,
  NAV_SHORTCUT_ROWS,
  NAV_SHORTCUTS,
  OPEN_NEW_TASK_EVENT,
  OPEN_SHORTCUTS_EVENT,
} from "./shortcuts";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function KeyChip({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-[4px] border border-border bg-bg-subtle px-1.5 font-mono text-[11px] leading-none text-text-muted">
      {children}
    </kbd>
  );
}

export function KeyboardShortcuts() {
  const navigate = useViewTransitionNavigate();
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const pendingG = React.useRef<number | null>(null);

  React.useEffect(() => {
    const onOpenEvent = () => setOpen(true);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, onOpenEvent);
    return () => window.removeEventListener(OPEN_SHORTCUTS_EVENT, onOpenEvent);
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"]')) {
        pendingG.current = null;
        return;
      }

      const key = event.key.toLowerCase();

      if (event.key === "?") {
        event.preventDefault();
        pendingG.current = null;
        setOpen(true);
        return;
      }

      if (pendingG.current && Date.now() - pendingG.current < 1200) {
        const destination = Object.entries(NAV_SHORTCUTS).find(
          ([, keys]) => keys[0] === "g" && keys[1] === key,
        );
        pendingG.current = null;
        if (destination) {
          event.preventDefault();
          const href = destination[0];
          navigate(href === "/daily" ? `/daily/${todayISO()}` : href);
          return;
        }
      }

      if (key === "g") {
        pendingG.current = Date.now();
        return;
      }

      if (key === "n") {
        if (pathname.startsWith("/tasks")) {
          event.preventDefault();
          window.dispatchEvent(new Event(OPEN_NEW_TASK_EVENT));
        } else if (pathname.startsWith("/daily")) {
          event.preventDefault();
          window.dispatchEvent(new Event(FOCUS_QUICK_ADD_EVENT));
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pathname, navigate]);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setOpen}
      title="Keyboard shortcuts"
      description="Move around without reaching for the mouse."
    >
      <div className="space-y-6">
        <section>
          <h3 className="mb-2 text-[12px] font-medium text-text-muted">Navigate</h3>
          <ul className="divide-y divide-border">
            {NAV_SHORTCUT_ROWS.map((row) => (
              <li key={row.href} className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-[13px] text-text">{row.label}</span>
                <span className="flex items-center gap-1">
                  {row.keys.map((key, index) => (
                    <KeyChip key={`${row.href}-${index}`}>{key}</KeyChip>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-2 text-[12px] font-medium text-text-muted">Actions</h3>
          <ul className="divide-y divide-border">
            {ACTION_SHORTCUT_ROWS.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-4 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[13px] text-text">{row.label}</span>
                  <span className="block text-[12px] text-text-muted">{row.note}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {row.keys.map((key, index) => (
                    <KeyChip key={`${row.label}-${index}`}>{key}</KeyChip>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </ResponsiveSheet>
  );
}
