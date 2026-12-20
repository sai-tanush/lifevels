"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Dumbbell,
  ListChecks,
  Scale,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { ExpenseMiniForm, TaskMiniForm, WeightMiniForm, WinMiniForm } from "./quick-forms";

type FormKey = "task" | "win" | "expense" | "weight";

const FORM_TILES: Array<{
  key: FormKey;
  label: string;
  hint: string;
  icon: LucideIcon;
}> = [
  { key: "task", label: "Task", hint: "Due today", icon: ListChecks },
  { key: "win", label: "Win", hint: "Something good", icon: CheckCircle2 },
  { key: "expense", label: "Expense", hint: "In ₹", icon: Wallet },
  { key: "weight", label: "Weight", hint: "In kg", icon: Scale },
];

const LINK_TILES: Array<{
  label: string;
  hint: string;
  href: string;
  icon: LucideIcon;
}> = [
  { label: "Habit log", hint: "Trackers", href: "/hobbies?new=1", icon: Activity },
  { label: "Workout", hint: "Hunter log", href: "/gym/log", icon: Dumbbell },
  { label: "Study session", hint: "Learning", href: "/learning?new=1", icon: BookOpen },
];

const FORM_TITLES: Record<FormKey, string> = {
  task: "New task",
  win: "New win",
  expense: "New expense",
  weight: "Log weight",
};

export function QuickAddSheet({
  open,
  onClose,
  onCloseAutoFocus,
}: {
  open: boolean;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const [active, setActive] = React.useState<FormKey | null>(null);

  React.useEffect(() => {
    if (!open) setActive(null);
  }, [open]);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-panel fixed inset-0 z-50 bg-black/30 md:hidden" />
        <Dialog.Content
          onCloseAutoFocus={onCloseAutoFocus}
          className="sheet-panel fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-lg border-t border-border bg-bg px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 text-text outline-none md:hidden"
        >
          <Dialog.Description className="sr-only">
            Add a task, win, expense or weight entry, or jump to a log.
          </Dialog.Description>
          <div className="mb-2 flex justify-center" aria-hidden="true">
            <span className="h-1 w-9 rounded-full bg-border" />
          </div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {active ? (
                <button
                  type="button"
                  onClick={() => setActive(null)}
                  aria-label="Back to quick add"
                  className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
                >
                  <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : null}
              <Dialog.Title className="truncate text-[16px] font-semibold tracking-[-0.02em] text-text">
                {active ? FORM_TITLES[active] : "Quick add"}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close quick add"
                className="flex h-9 w-9 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

        {active === "task" ? (
          <TaskMiniForm autoFocus onDone={onClose} onCancel={() => setActive(null)} />
        ) : active === "win" ? (
          <WinMiniForm autoFocus onDone={onClose} onCancel={() => setActive(null)} />
        ) : active === "expense" ? (
          <ExpenseMiniForm autoFocus onDone={onClose} onCancel={() => setActive(null)} />
        ) : active === "weight" ? (
          <WeightMiniForm autoFocus onDone={onClose} onCancel={() => setActive(null)} />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {FORM_TILES.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.key}
                  type="button"
                  onClick={() => setActive(tile.key)}
                  className="flex min-h-[68px] flex-col items-start justify-center gap-0.5 rounded-md border border-border bg-bg px-3 py-2.5 text-left transition-colors duration-150 ease-out active:bg-bg-subtle hover:bg-bg-subtle"
                >
                  <span className="flex items-center gap-2 text-[13px] font-medium text-text">
                    <Icon className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                    {tile.label}
                  </span>
                  <span className="pl-6 text-[11px] text-text-muted">{tile.hint}</span>
                </button>
              );
            })}
            {LINK_TILES.map((tile, index) => {
              const Icon = tile.icon;
              const wide = index === LINK_TILES.length - 1 && LINK_TILES.length % 2 === 1;
              return (
                <Link
                  key={tile.href}
                  href={tile.href}
                  onClick={onClose}
                  className={`flex min-h-[68px] flex-col items-start justify-center gap-0.5 rounded-md border border-border bg-bg px-3 py-2.5 text-left transition-colors duration-150 ease-out active:bg-bg-subtle hover:bg-bg-subtle ${
                    wide ? "col-span-2" : ""
                  }`}
                >
                  <span className="flex items-center gap-2 text-[13px] font-medium text-text">
                    <Icon className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                    {tile.label}
                  </span>
                  <span className="pl-6 text-[11px] text-text-muted">{tile.hint}</span>
                </Link>
              );
            })}
          </div>
        )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
