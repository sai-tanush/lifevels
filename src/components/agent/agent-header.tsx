"use client";

import * as React from "react";
import Link from "next/link";
import { MoreHorizontal, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { AgentMark } from "./agent-mark";

export type AgentOptionsMenuProps = {
  menuRef?: React.RefObject<HTMLDivElement | null>;
  hasSettings: boolean;
  pauseChecked: boolean;
  pauseDisabled: boolean;
  onTogglePause: () => void;
  canClear: boolean;
  clearing: boolean;
  onClear: () => void;
  onOpenSettings: () => void;
  onCloseMenu: () => void;
};

export function AgentOptionsMenu({
  menuRef,
  hasSettings,
  pauseChecked,
  pauseDisabled,
  onTogglePause,
  canClear,
  clearing,
  onClear,
  onOpenSettings,
  onCloseMenu,
}: AgentOptionsMenuProps) {
  return (
    <div
      ref={menuRef}
      id="agent-options-menu"
      data-testid="agent-options-menu"
      role="dialog"
      aria-label="Chat options"
      tabIndex={-1}
      className="absolute right-0 top-[calc(100%+4px)] z-20 w-60 rounded-lg border border-border bg-bg p-1 text-start shadow-[var(--shadow-popover)] outline-none"
    >
      {hasSettings ? (
        <>
          <div className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-1">
            <span className="min-w-0 flex-1 text-[13px] text-text">Pause agent</span>
            <Switch
              checked={pauseChecked}
              onCheckedChange={() => onTogglePause()}
              ariaLabel="Pause agent"
              ariaDescribedBy="agent-pause-description"
              title="Pause: ask before every change"
              disabled={pauseDisabled}
            />
          </div>
          <span id="agent-pause-description" className="sr-only">
            Pause: ask before every change
          </span>
          <div role="separator" className="my-1 h-px bg-border" />
        </>
      ) : null}
      <button
        type="button"
        onClick={() => {
          onCloseMenu();
          onClear();
        }}
        disabled={!canClear || clearing}
        className="flex min-h-11 w-full items-center rounded-md px-2 text-start text-[13px] text-text transition-colors duration-150 ease-out hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50 lg:min-h-9"
      >
        {clearing ? "Clearing…" : "New chat"}
      </button>
      <Link
        href="/settings/agent"
        onClick={() => {
          onCloseMenu();
          onOpenSettings();
        }}
        className="flex min-h-11 items-center rounded-md px-2 text-[13px] text-text transition-colors duration-150 ease-out hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-9"
      >
        Agent settings
      </Link>
    </div>
  );
}

export type AgentHeaderProps = Omit<AgentOptionsMenuProps, "menuRef" | "onCloseMenu"> & {
  paused: boolean;
  onClose: () => void;
  menuOpen?: boolean;
  onMenuOpenChange?: (open: boolean) => void;
};

export function AgentHeader({
  paused,
  hasSettings,
  pauseChecked,
  pauseDisabled,
  onTogglePause,
  canClear,
  clearing,
  onClear,
  onOpenSettings,
  onClose,
  menuOpen: controlledMenuOpen,
  onMenuOpenChange,
}: AgentHeaderProps) {
  const [internalMenuOpen, setInternalMenuOpen] = React.useState(false);
  const menuOpen = controlledMenuOpen ?? internalMenuOpen;
  const setMenuOpen = onMenuOpenChange ?? setInternalMenuOpen;
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!menuOpen) return;
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    const focusFrame = window.requestAnimationFrame(() => menu?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setMenuOpen(false);
      trigger?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menu?.contains(target) || trigger?.contains(target)) return;
      setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [menuOpen, setMenuOpen]);

  return (
    <header className="sticky top-0 z-10 flex h-[calc(56px+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-border bg-bg px-4 pt-[env(safe-area-inset-top)] md:h-14 md:pt-0">
      <AgentMark size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold leading-tight text-text">Ask Planvell</p>
        {paused ? null : <p className="text-[11px] leading-tight text-text-muted">Auto-apply on</p>}
      </div>
      <div className="relative flex shrink-0 items-center gap-0.5">
        <button
          ref={triggerRef}
          type="button"
          aria-label="Chat options"
          title="Chat options"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? "agent-options-menu" : undefined}
          data-testid="agent-menu-button"
          onClick={() => setMenuOpen(!menuOpen)}
          className={cn(
            "flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-9 md:w-9",
            menuOpen && "bg-bg-muted text-text",
          )}
        >
          <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Close assistant"
          title="Close"
          onClick={onClose}
          className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-9 md:w-9"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        {menuOpen ? (
          <AgentOptionsMenu
            menuRef={menuRef}
            hasSettings={hasSettings}
            pauseChecked={pauseChecked}
            pauseDisabled={pauseDisabled}
            onTogglePause={onTogglePause}
            canClear={canClear}
            clearing={clearing}
            onClear={onClear}
            onOpenSettings={onOpenSettings}
            onCloseMenu={() => setMenuOpen(false)}
          />
        ) : null}
      </div>
    </header>
  );
}
