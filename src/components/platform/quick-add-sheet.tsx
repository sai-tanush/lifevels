"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Bot,
  CheckCircle2,
  Dumbbell,
  ListChecks,
  Scale,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { openAgentPanel } from "@/components/agent/agent-panel-events";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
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
  hunterEnabled = true,
  onClose,
}: {
  open: boolean;
  hunterEnabled?: boolean;
  onClose: () => void;
}) {
  const [active, setActive] = React.useState<FormKey | null>(null);
  const linkTiles = React.useMemo(
    () => LINK_TILES.filter((tile) => hunterEnabled || !tile.href.startsWith("/gym")),
    [hunterEnabled],
  );

  React.useEffect(() => {
    if (!open) setActive(null);
  }, [open]);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={active ? FORM_TITLES[active] : "Quick add"}
      description={active ? undefined : "Log a quick entry or jump to a module."}
      leading={
        active ? (
          <button
            type="button"
            onClick={() => setActive(null)}
            aria-label="Back to quick add"
            className="-ml-1 flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-9 lg:w-9"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : undefined
      }
    >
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
          <button
            type="button"
            onClick={() => {
              onClose();
              openAgentPanel();
            }}
            className="col-span-2 flex min-h-[68px] flex-col items-start justify-center gap-0.5 rounded-md border border-accent/40 bg-bg px-3 py-2.5 text-left transition-colors duration-150 ease-out active:bg-bg-subtle hover:bg-bg-subtle"
          >
            <span className="flex items-center gap-2 text-[13px] font-medium text-text">
              <Bot className="h-4 w-4 text-accent-text" strokeWidth={1.75} aria-hidden="true" />
              Ask Lifevels
            </span>
            <span className="pl-6 text-[11px] text-text-muted">Chat</span>
          </button>
          {linkTiles.map((tile, index) => {
            const Icon = tile.icon;
            const wide = index === linkTiles.length - 1 && linkTiles.length % 2 === 1;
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
    </ResponsiveSheet>
  );
}
