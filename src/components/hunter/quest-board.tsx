"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import type { Rank } from "@/lib/xp";
import {
  RANK_SCALE_ORDER,
  formatRankScale,
  scaleRequirements,
} from "@/lib/quest-scale";
import {
  decrementQuestAction,
  incrementQuestAction,
  updateTemplateAction,
} from "@/app/(hunter)/gym/actions";
import { SystemPanel } from "./system-panel";
import { XPBar } from "./xp-bar";
import { RankBadge } from "./rank-badge";
import { useHunterSystem } from "./system-provider";
import { playCue } from "./sound";
import { CountUp } from "./count-up";
import { claimOnceKey, questLabel, questNoticeForState, questNoticeKey } from "./notices";
import { formatNumber } from "./format";
import type { DailyTemplateClient, DungeonViewClient, QuestViewClient } from "./types";

const QUEST_UNITS = ["reps", "km", "min", "sec"] as const;

function quickSteps(unit: string): [number, number] {
  if (unit === "km") return [0.5, 1];
  if (unit === "min") return [5, 15];
  if (unit === "sec") return [30, 60];
  return [10, 25];
}

function percentFromRows(rows: QuestViewClient["rows"]): number {
  return Math.round(
    (rows.reduce(
      (sum, item) => sum + (item.target <= 0 ? 1 : Math.min(1, item.current / item.target)),
      0,
    ) /
      Math.max(1, rows.length)) *
      100,
  );
}

function dungeonHeadline(dungeon: DungeonViewClient): string {
  const row = dungeon.rows[0];
  if (!row) return dungeon.quest.title;
  const req = row.requirement;
  if (req.exercise === "Total Volume") {
    return `${formatNumber(req.target)} kg volume`;
  }
  if (req.exercise === "Sessions") {
    return `${req.target} session${req.target === 1 ? "" : "s"}`;
  }
  return `${formatNumber(req.target)} ${req.unit} ${req.exercise}`;
}

function dungeonRequirementLabel(dungeon: DungeonViewClient): string {
  const row = dungeon.rows[0];
  if (!row) return "";
  if (row.requirement.exercise === "Total Volume") return "Total volume lifted this week";
  if (row.requirement.exercise === "Sessions") return "Workout sessions this week";
  return row.requirement.exercise;
}

function dungeonTimeLeft(weekEnd: string, today: string): string {
  const end = Date.parse(`${weekEnd}T00:00:00Z`);
  const start = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(end) || !Number.isFinite(start)) return "";
  const days = Math.max(0, Math.round((end - start) / 86_400_000));
  if (days === 0) return "Ends today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

function DungeonGate({ cleared }: { cleared: boolean }) {
  return (
    <span className="dungeon-gate" data-cleared={cleared} aria-hidden="true">
      <svg viewBox="0 0 64 64" className="dungeon-gate-svg" fill="none">
        <ellipse cx="32" cy="32" rx="29" ry="29" stroke="currentColor" strokeOpacity="0.22" />
        <ellipse
          cx="32"
          cy="32"
          rx="21"
          ry="28"
          stroke="currentColor"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <ellipse
          cx="32"
          cy="32"
          rx="13"
          ry="21"
          stroke="currentColor"
          strokeOpacity="0.75"
          strokeDasharray="3 3"
        />
        <path
          d="M32 20 L42 32 L32 44 L22 32 Z"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <circle cx="32" cy="32" r="2.5" fill="currentColor" />
      </svg>
    </span>
  );
}

function StatusTag({ status }: { status: "active" | "cleared" | "failed" }) {
  const style =
    status === "cleared"
      ? { color: "#F5C451", border: "rgba(245,196,81,0.6)", bg: "rgba(245,196,81,0.1)" }
      : status === "failed"
        ? { color: "#FF8A95", border: "rgba(255,77,94,0.6)", bg: "rgba(255,77,94,0.1)" }
        : { color: "#7CC7FF", border: "rgba(63,169,255,0.55)", bg: "rgba(63,169,255,0.08)" };
  const label = status === "cleared" ? "Cleared" : status === "failed" ? "Failed" : "Active";
  return (
    <span
      className="hunter-mono inline-flex h-7 items-center border px-2 text-[9.5px] tracking-[0.14em] uppercase"
      style={{
        color: style.color,
        borderColor: style.border,
        backgroundColor: style.bg,
        boxShadow: `inset 0 0 10px ${style.bg}`,
      }}
    >
      {label}
    </span>
  );
}

export function QuestClearOverlay({
  xp,
  title,
  preview = false,
  onClose,
}: {
  xp: number;
  title: string;
  preview?: boolean;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  React.useEffect(() => {
    const timer = preview ? null : window.setTimeout(() => closeRef.current(), 2200);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") closeRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [preview]);

  return (
    <motion.div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-[#05070F]/88 px-4 hunter-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Daily quest completed"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0.12 : 0.22 }}
    >
      <motion.div
        className="hp-panel hp-panel-gold sys-window w-full max-w-[420px] text-center"
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: [0.94, 1.02, 1] }}
        transition={reduceMotion ? { duration: 0.12 } : { duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="hp-shimmer" aria-hidden="true" />
        <p className="hunter-mono text-[10px] tracking-[0.26em] text-[#F5C451] uppercase">
          System Notification
        </p>
        <h2 className="hunter-display mt-2 text-[clamp(30px,9vw,44px)] leading-none font-bold text-[#F5C451] drop-shadow-[0_0_18px_rgba(245,196,81,0.45)]">
          Quest Cleared
        </h2>
        <p className="sys-msg mt-3 text-[12px]" data-tone="gold">
          [You have completed the Daily Quest.]
        </p>
        <p className="hunter-mono mt-1 text-[11px] text-[#8FA9CC]">{title}</p>
        <div className="quest-rewards mx-auto mt-4 max-w-[260px] text-left">
          <div className="quest-reward-row">
            <span>XP</span>
            <span>+{xp.toLocaleString("en-IN")} XP</span>
          </div>
          <div className="quest-reward-row">
            <span>Stat points</span>
            <span>+1 on level up</span>
          </div>
        </div>
        <p className="hunter-mono mt-4 text-[9.5px] tracking-[0.16em] text-[#8FA9CC] uppercase">
          Tap to continue
        </p>
      </motion.div>
    </motion.div>
  );
}

type TemplateRow = {
  key: number;
  exercise: string;
  target: string;
  unit: string;
};

export function QuestBoard({
  today,
  initialQuest,
  dungeons,
  template,
  rank,
  rankTitle,
  rankScale,
  exerciseNames,
  weekVolumeKg,
  weekSessions,
}: {
  today: string;
  initialQuest: QuestViewClient | null;
  dungeons: DungeonViewClient[];
  template: DailyTemplateClient;
  rank: Rank;
  rankTitle: string;
  rankScale: number;
  exerciseNames: string[];
  weekVolumeKg: number;
  weekSessions: number;
}) {
  const { notify, haptic } = useHunterSystem();
  const router = useRouter();
  const [quest, setQuest] = React.useState<QuestViewClient | null>(initialQuest);
  const [pendingIndex, setPendingIndex] = React.useState<number | null>(null);
  const [customAmounts, setCustomAmounts] = React.useState<Record<number, string>>({});
  const [customOpenIndex, setCustomOpenIndex] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [infoOpen, setInfoOpen] = React.useState(false);
  const [clearedEvent, setClearedEvent] = React.useState<{ xp: number; title: string } | null>(
    null,
  );
  const [currentTemplate, setCurrentTemplate] = React.useState<DailyTemplateClient>(template);
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editorTitle, setEditorTitle] = React.useState(template.title);
  const [editorRows, setEditorRows] = React.useState<TemplateRow[]>([]);
  const [editorError, setEditorError] = React.useState<string | null>(null);
  const [editorPending, setEditorPending] = React.useState(false);
  const rowKeyRef = React.useRef(1);
  const announcedRef = React.useRef(false);

  React.useEffect(() => {
    setQuest(initialQuest);
  }, [initialQuest]);

  React.useEffect(() => {
    setCurrentTemplate(template);
  }, [template]);

  const initialLabel = questLabel(initialQuest?.quest.title ?? "Daily Quest");
  const initialStatus = initialQuest?.quest.status ?? null;
  const initialRewardXp = initialQuest?.quest.rewardXp ?? 0;
  const initialRowsLeft = initialQuest ? initialQuest.rows.filter((row) => !row.done).length : 0;

  React.useEffect(() => {
    if (announcedRef.current) return;
    announcedRef.current = true;
    if (!initialStatus) return;
    if (!claimOnceKey(questNoticeKey(today, initialStatus))) return;
    notify(
      questNoticeForState(initialLabel, initialStatus, {
        remaining: initialRowsLeft,
        rewardXp: initialRewardXp,
      }),
    );
  }, [initialLabel, initialRewardXp, initialRowsLeft, initialStatus, notify, today]);

  const handleIncrement = (index: number, rawAmount: number) => {
    if (!quest || quest.quest.status !== "active" || pendingIndex !== null) return;
    const row = quest.rows[index];
    if (!row) return;
    const amount = Math.round(rawAmount * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter an amount above 0.");
      return;
    }
    setError(null);
    setPendingIndex(index);

    const previous = quest;
    const optimisticRows = quest.rows.map((item) =>
      item.index === index
        ? {
            ...item,
            manual: item.manual + amount,
            current: Math.min(item.target, Math.round((item.current + amount) * 100) / 100),
            done: item.target > 0 ? item.current + amount >= item.target : true,
          }
        : item,
    );
    const optimisticPercent = percentFromRows(optimisticRows);
    setQuest({ ...quest, rows: optimisticRows, percent: optimisticPercent });

    void incrementQuestAction({ questId: quest.quest.id, index, amount })
      .then((result) => {
        if (!result.ok || !result.view) {
          setQuest(previous);
          setError(result.error ?? "Could not update the quest.");
          return;
        }
        const previouslyDone = new Set(
          previous.rows.filter((item) => item.done).map((item) => item.index),
        );
        const objectiveCompleted = result.view.rows.some(
          (item) => item.done && !previouslyDone.has(item.index),
        );
        setQuest(result.view);
        setCustomAmounts((current) => ({ ...current, [index]: "" }));
        setCustomOpenIndex((current) => (current === index ? null : current));
        if (result.cleared) {
          claimOnceKey(questNoticeKey(result.view.quest.date, "cleared"));
          haptic("clear");
          setClearedEvent({
            xp: result.xpGained,
            title: questLabel(result.view.quest.title),
          });
          notify({
            title: "Quest Cleared",
            message: "[You have completed the Daily Quest.]",
            tone: "success",
            cue: "clear",
            autoDismissMs: 4000,
          });
          router.refresh();
        } else if (objectiveCompleted) {
          haptic("objective");
          playCue("objective");
        }
      })
      .catch(() => {
        setQuest(previous);
        setError("Could not update the quest.");
      })
      .finally(() => setPendingIndex(null));
  };

  const handleDecrement = (index: number, step: number) => {
    if (!quest || quest.quest.status !== "active" || pendingIndex !== null) return;
    const row = quest.rows[index];
    if (!row || row.manual <= 0) return;
    const amount = Math.min(step, row.manual);
    setError(null);
    setPendingIndex(index);

    const previous = quest;
    const optimisticRows = quest.rows.map((item) => {
      if (item.index !== index) return item;
      const manual = Math.max(0, Math.round((item.manual - amount) * 100) / 100);
      const current = Math.min(item.target, Math.round((item.auto + manual) * 100) / 100);
      return {
        ...item,
        manual,
        current,
        done: item.target > 0 ? current >= item.target : true,
      };
    });
    setQuest({ ...quest, rows: optimisticRows, percent: percentFromRows(optimisticRows) });

    void decrementQuestAction({ questId: quest.quest.id, index, amount })
      .then((result) => {
        if (!result.ok || !result.view) {
          setQuest(previous);
          setError(result.error ?? "Could not update the quest.");
          return;
        }
        setQuest(result.view);
      })
      .catch(() => {
        setQuest(previous);
        setError("Could not update the quest.");
      })
      .finally(() => setPendingIndex(null));
  };

  const submitCustom = (index: number) => {
    const raw = customAmounts[index] ?? "";
    const amount = Number(raw);
    if (!raw.trim() || !Number.isFinite(amount) || amount <= 0) {
      setError("Enter an amount above 0.");
      return;
    }
    handleIncrement(index, amount);
  };

  const openEditor = () => {
    setEditorTitle(currentTemplate.title);
    setEditorRows(
      currentTemplate.requirements.map((req) => ({
        key: rowKeyRef.current++,
        exercise: req.exercise,
        target: String(req.target),
        unit: req.unit,
      })),
    );
    setEditorError(null);
    setEditorOpen(true);
  };

  const handleSaveTemplate = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editorPending) return;
    if (editorRows.length === 0) {
      setEditorError("Add at least one requirement.");
      return;
    }
    const requirements = editorRows.map((row) => ({
      exercise: row.exercise.trim(),
      target: Number(row.target),
      unit: row.unit,
    }));
    if (requirements.some((req) => !req.exercise)) {
      setEditorError("Every requirement needs an exercise.");
      return;
    }
    if (requirements.some((req) => !Number.isFinite(req.target) || req.target <= 0)) {
      setEditorError("Targets must be above 0.");
      return;
    }
    setEditorError(null);
    setEditorPending(true);
    void updateTemplateAction({ title: editorTitle, requirements })
      .then((result) => {
        if (!result.ok || !result.template) {
          setEditorError(result.error ?? "Could not save the template.");
          return;
        }
        setCurrentTemplate(result.template);
        setEditorOpen(false);
        notify({
          title: "Template Saved",
          message: "[Daily Quest template updated.]",
          tone: "success",
          autoDismissMs: 3600,
        });
        router.refresh();
      })
      .catch(() => setEditorError("Could not save the template."))
      .finally(() => setEditorPending(false));
  };

  const activeQuest = quest;
  const label = activeQuest ? questLabel(activeQuest.quest.title) : "Strength Training";
  const status = activeQuest?.quest.status ?? "active";
  const effectiveRequirements = scaleRequirements(currentTemplate.requirements, rank);
  const scaleLadder = RANK_SCALE_ORDER.map(
    (entry) => `${entry.rank} ×${formatRankScale(entry.factor)}`,
  ).join(" · ");

  return (
    <div className="w-full">
      <div className="grid gap-6 min-[1100px]:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] min-[1100px]:items-start">
        <div className="min-w-0 min-[1100px]:col-start-1 min-[1100px]:row-start-1">
          {activeQuest ? (
            <SystemPanel
              eyebrow={status === "failed" ? "Penalty Zone" : "Daily Quest"}
              title={`Daily Quest: ${label}`}
              tone={status === "cleared" ? "gold" : status === "failed" ? "danger" : "cyan"}
              pulse={status === "failed"}
              shimmer={status === "cleared"}
              headerRight={<StatusTag status={status} />}
              className="min-w-0"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p
                  className="sys-msg min-w-0 flex-1"
                  data-tone={
                    status === "cleared" ? "gold" : status === "failed" ? "danger" : "cyan"
                  }
                >
                  {status === "cleared"
                    ? "[You have completed the Daily Quest.]"
                    : status === "failed"
                      ? "[WARNING: Daily Quest failed. Penalty Zone active.]"
                      : `[Daily Quest: ${label} has arrived.]`}
                </p>
                {status === "active" ? (
                  <span className="sys-info shrink-0">
                    <button
                      type="button"
                      onClick={() => setInfoOpen((open) => !open)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setInfoOpen(false);
                      }}
                      aria-label="How quest progress is logged"
                      aria-expanded={infoOpen}
                      aria-controls="quest-info-tip"
                      className="sys-info-btn"
                    >
                      <Info className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    </button>
                    <span
                      id="quest-info-tip"
                      role="tooltip"
                      className="sys-info-tip"
                      data-open={infoOpen}
                    >
                      Completions logged in the workout logger fill these automatically. Use −, +10,
                      +25 or ⋯ to log progress by hand.
                    </span>
                  </span>
                ) : null}
              </div>

              <div className="mt-4 mb-2 flex flex-wrap items-center gap-2">
                <span className="sys-section-label flex-1">Goals</span>
                <span className="hunter-mono text-[11px] text-[#DCEBFF]">
                  <CountUp value={activeQuest.percent} format={(n) => `${Math.round(n)}%`} />
                </span>
              </div>
              <XPBar
                value={activeQuest.percent}
                max={100}
                hideLabels
                color={
                  status === "cleared" ? "#F5C451" : status === "failed" ? "#FF4D5E" : "#3FA9FF"
                }
                height={8}
              />

              <ul className="goal-list mt-3">
                {activeQuest.rows.map((row) => {
                  const unit = row.requirement.unit;
                  const [smallStep, largeStep] = quickSteps(unit);
                  const rowPending = pendingIndex === row.index;
                  const customValue = customAmounts[row.index] ?? "";
                  const customOpen = customOpenIndex === row.index;
                  return (
                    <li
                      key={row.index}
                      data-done={row.done}
                      data-pending={rowPending}
                      aria-busy={rowPending || undefined}
                      className="goal-row"
                    >
                      <div className="goal-head">
                        <span className="goal-check" data-done={row.done} aria-hidden="true">
                          <Check className="h-3 w-3" strokeWidth={2.6} />
                        </span>
                        <span className="goal-name" title={row.requirement.exercise}>
                          {row.requirement.exercise}
                        </span>
                        <span className="goal-dots" aria-hidden="true" />
                        <span
                          className="goal-value"
                          data-done={row.done}
                          title={`Auto from sets: ${formatNumber(row.auto)} ${unit} · Manual: ${formatNumber(row.manual)} ${unit}`}
                        >
                          [<CountUp value={row.current} format={formatNumber} />/
                          {formatNumber(row.target)}]
                        </span>
                        {status === "active" && !row.done ? (
                          <div
                            className="goal-controls-inline"
                            role="group"
                            aria-label={`Adjust progress for ${row.requirement.exercise}`}
                          >
                            <button
                              type="button"
                              onClick={() => handleDecrement(row.index, largeStep)}
                              disabled={pendingIndex !== null || row.manual <= 0}
                              aria-label={`Decrease ${row.requirement.exercise} manual progress by ${formatNumber(Math.min(largeStep, row.manual))}`}
                              title={
                                row.manual > 0
                                  ? `Remove ${formatNumber(Math.min(largeStep, row.manual))} manual progress`
                                  : "No manual progress to remove"
                              }
                              className="goal-step"
                            >
                              <span aria-hidden="true">−</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleIncrement(row.index, smallStep)}
                              disabled={pendingIndex !== null}
                              aria-label={`Add ${formatNumber(smallStep)} ${unit} to ${row.requirement.exercise}`}
                              title={`Add ${formatNumber(smallStep)}`}
                              className="goal-step goal-step-add"
                            >
                              <span aria-hidden="true">+{formatNumber(smallStep)}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleIncrement(row.index, largeStep)}
                              disabled={pendingIndex !== null}
                              aria-label={`Add ${formatNumber(largeStep)} ${unit} to ${row.requirement.exercise}`}
                              title={`Add ${formatNumber(largeStep)}`}
                              className="goal-step goal-step-add"
                            >
                              <span aria-hidden="true">+{formatNumber(largeStep)}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCustomOpenIndex((current) =>
                                  current === row.index ? null : row.index,
                                )
                              }
                              disabled={pendingIndex !== null}
                              aria-expanded={customOpen}
                              aria-label={`Custom amount for ${row.requirement.exercise}`}
                              title="Custom amount"
                              className="goal-step goal-step-custom"
                            >
                              <span aria-hidden="true">⋯</span>
                            </button>
                          </div>
                        ) : null}
                      </div>
                      {status === "active" && !row.done && customOpen ? (
                        <form
                          className="goal-custom-row"
                          onSubmit={(event) => {
                            event.preventDefault();
                            submitCustom(row.index);
                          }}
                        >
                          <label className="sr-only" htmlFor={`quest-custom-${row.index}`}>
                            Custom amount for {row.requirement.exercise}
                          </label>
                          <input
                            id={`quest-custom-${row.index}`}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            value={customValue}
                            onChange={(event) =>
                              setCustomAmounts((current) => ({
                                ...current,
                                [row.index]: event.target.value,
                              }))
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Escape") setCustomOpenIndex(null);
                            }}
                            disabled={pendingIndex !== null}
                            autoFocus
                            placeholder={`Amount (${unit})`}
                            aria-label={`Custom amount for ${row.requirement.exercise}`}
                            className="hp-input goal-custom-input"
                          />
                          <button
                            type="submit"
                            disabled={pendingIndex !== null || customValue.trim() === ""}
                            className="hp-btn hp-btn-gold hp-btn-sm"
                          >
                            Add
                          </button>
                        </form>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {status === "cleared" ? (
                <div className="quest-rewards mt-4">
                  <span className="sys-section-label mb-2">Rewards</span>
                  <div className="quest-reward-row">
                    <span>XP</span>
                    <span>+{activeQuest.quest.rewardXp} XP</span>
                  </div>
                  <div className="quest-reward-row">
                    <span>Stat points</span>
                    <span>+1 on level up</span>
                  </div>
                </div>
              ) : (
                <div className="quest-warning mt-4">
                  <span className="quest-warning-glyph" aria-hidden="true">
                    [!]
                  </span>
                  <div className="min-w-0">
                    <p>
                      Failing to complete the Daily Quest will result in an appropriate penalty.
                    </p>
                    <p className="mt-1 text-[10px] text-[#FF8A95]/90">
                      Penalty: −{activeQuest.quest.penaltyXp} XP · Penalty Zone · streak reset
                    </p>
                  </div>
                </div>
              )}

              {error ? (
                <p role="alert" className="hunter-mono mt-3 text-[11px] text-[#FF8A95]">
                  {error}
                </p>
              ) : null}

              <div className="hp-divider my-5" />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="hunter-mono text-[10.5px] text-[#8FA9CC]">
                  {status === "cleared"
                    ? "Quest cleared · Resets at midnight · Asia/Kolkata"
                    : "Rollover at midnight · Asia/Kolkata"}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={status === "cleared" ? "/gym/records" : "/gym/log"}
                    className="hp-btn hp-btn-ghost hp-btn-sm"
                  >
                    {status === "cleared"
                      ? "View records"
                      : status === "failed"
                        ? "Start today's workout"
                        : "Log sets to auto-fill"}
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </SystemPanel>
          ) : (
            <SystemPanel eyebrow="Daily Quest" title="No quest generated" className="min-w-0">
              <p className="hunter-mono text-[12px] text-[#8FA9CC]">
                Reload once to generate today&apos;s quest from the template below.
              </p>
            </SystemPanel>
          )}
        </div>
        <div className="min-w-0 space-y-6 min-[1100px]:col-start-2 min-[1100px]:row-start-1">
          <SystemPanel
            eyebrow="Weekly Gates"
            title="Weekly Dungeons"
            className="min-w-0"
            headerRight={
              <span className="hunter-mono text-[10.5px] text-[#8FA9CC]">
                {formatNumber(weekVolumeKg)} kg · {weekSessions} session
                {weekSessions === 1 ? "" : "s"} this week
              </span>
            }
          >
            <p className="hunter-mono mb-4 text-[10.5px] text-[#8FA9CC]">
              Gates open when the weekly target is reached · +500 XP each
            </p>
            {dungeons.length === 0 ? (
              <p className="hunter-mono text-[12px] text-[#8FA9CC]">
                No dungeons generated for this week yet.
              </p>
            ) : (
              <div className="dungeon-grid">
                {dungeons.map((dungeon) => {
                  const row = dungeon.rows[0];
                  const cleared = dungeon.quest.status === "cleared";
                  const timeLeft = cleared
                    ? "Gate cleared"
                    : dungeonTimeLeft(dungeon.weekEnd, today);
                  return (
                    <article key={dungeon.quest.id} className="dungeon-card" data-cleared={cleared}>
                      <div className="dungeon-card-head">
                        <DungeonGate cleared={cleared} />
                        <div className="min-w-0 flex-1">
                          <p className="hunter-mono text-[9.5px] tracking-[0.14em] text-[#7CC7FF] uppercase">
                            {dungeon.weekStart.slice(5)} → {dungeon.weekEnd.slice(5)}
                          </p>
                          <h3 className="hunter-display mt-0.5 text-[16px] leading-tight font-bold text-[#DCEBFF]">
                            {dungeonHeadline(dungeon)}
                          </h3>
                          <p className="hunter-mono mt-1 text-[10.5px] text-[#8FA9CC]">
                            {dungeonRequirementLabel(dungeon)}
                          </p>
                        </div>
                        <StatusTag status={dungeon.quest.status} />
                      </div>
                      {row ? (
                        <>
                          <div className="mt-3">
                            <XPBar
                              value={row.current}
                              max={row.target}
                              label="Gate progress"
                              valueLabel={
                                <>
                                  <CountUp value={row.current} format={formatNumber} /> /{" "}
                                  {formatNumber(row.target)} {row.requirement.unit}
                                </>
                              }
                              color={cleared ? "#F5C451" : "#3FA9FF"}
                              height={9}
                            />
                          </div>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <span className="hunter-mono text-[10.5px] font-bold text-[#F5C451]">
                              +{dungeon.quest.rewardXp} XP
                            </span>
                            <span className="hunter-mono text-[10px] tracking-[0.12em] text-[#8FA9CC] uppercase">
                              {timeLeft}
                              {!cleared && !row.done
                                ? ` · ${formatNumber(Math.max(0, row.target - row.current))} ${row.requirement.unit} to open`
                                : ""}
                            </span>
                          </div>
                        </>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </SystemPanel>

          <SystemPanel
            eyebrow="Configuration"
            title="Daily Quest Template"
            headerRight={
              editorOpen ? (
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="hp-btn hp-btn-ghost hp-btn-sm"
                >
                  <ChevronUp className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  Close editor
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openEditor}
                  className="hp-btn hp-btn-ghost hp-btn-sm"
                >
                  <ChevronDown className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  Edit template
                </button>
              )
            }
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="hunter-mono text-[11px] text-[#DCEBFF]">
                {currentTemplate.title}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <span className="hp-label">Your rank</span>
                <RankBadge rank={rank} size="sm" />
                <span className="hunter-mono text-[10.5px] text-[#8FA9CC]">
                  {rankTitle} · targets ×{formatRankScale(rankScale)}
                </span>
              </span>
            </div>

            {!editorOpen ? (
              <>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="hp-label mb-2 text-[9.5px]">Base targets · Rank E</p>
                    <ul className="flex flex-wrap gap-2">
                      {currentTemplate.requirements.map((req, index) => (
                        <li
                          key={`${req.exercise}-${index}`}
                          className="hunter-mono border border-[#3FA9FF]/20 bg-[#05070F]/50 px-2.5 py-1.5 text-[11px] text-[#DCEBFF]"
                        >
                          {req.exercise}{" "}
                          <span className="text-[#8FA9CC]">
                            {formatNumber(req.target)} {req.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="hp-label mb-2 text-[9.5px]">
                      Scaled for {rankTitle} · Rank {rank}
                    </p>
                    <ul className="flex flex-wrap gap-2">
                      {effectiveRequirements.map((req, index) => (
                        <li
                          key={`${req.exercise}-scaled-${index}`}
                          className="hunter-mono border border-[#F5C451]/30 bg-[#F5C451]/6 px-2.5 py-1.5 text-[11px] text-[#F5C451]"
                        >
                          {req.exercise}{" "}
                          <span className="text-[#FFE3A1]">
                            {formatNumber(req.target)} {req.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <p className="hunter-mono mt-3 text-[10.5px] leading-relaxed text-[#8FA9CC]">
                  The template stores base targets for Rank E. Each day the System scales them to
                  your rank — {scaleLadder}. Rank {rank} is active now (×
                  {formatRankScale(rankScale)}). Edits apply from the next daily generation.
                </p>
              </>
            ) : (
              <>
                <p className="hunter-mono mt-4 text-[10.5px] leading-relaxed text-[#8FA9CC]">
                  Enter base targets for Rank E. The System scales them by rank when each daily
                  quest is generated — {scaleLadder}. Your current rank ({rank} · {rankTitle})
                  applies ×{formatRankScale(rankScale)}.
                </p>
                <form onSubmit={handleSaveTemplate} className="mt-3 space-y-4">
                <div>
                  <label htmlFor="quest-template-title" className="hp-label mb-1.5 block">
                    Template title
                  </label>
                  <input
                    id="quest-template-title"
                    value={editorTitle}
                    onChange={(event) => setEditorTitle(event.target.value)}
                    maxLength={60}
                    disabled={editorPending}
                    className="hp-input max-w-[320px]"
                  />
                </div>

                <datalist id="hunter-exercise-names">
                  {exerciseNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>

                <ul className="space-y-2">
                  {editorRows.map((row, index) => (
                    <li
                      key={row.key}
                      className="grid gap-2 border border-[#3FA9FF]/15 bg-[#05070F]/45 p-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.7fr)_minmax(0,0.7fr)_44px]"
                    >
                      <label className="sr-only" htmlFor={`tpl-exercise-${row.key}`}>
                        Exercise {index + 1}
                      </label>
                      <input
                        id={`tpl-exercise-${row.key}`}
                        list="hunter-exercise-names"
                        value={row.exercise}
                        onChange={(event) =>
                          setEditorRows((rows) =>
                            rows.map((item) =>
                              item.key === row.key
                                ? { ...item, exercise: event.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="Exercise"
                        disabled={editorPending}
                        className="hp-input"
                      />
                      <label className="sr-only" htmlFor={`tpl-target-${row.key}`}>
                        Target {index + 1}
                      </label>
                      <input
                        id={`tpl-target-${row.key}`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={row.target}
                        onChange={(event) =>
                          setEditorRows((rows) =>
                            rows.map((item) =>
                              item.key === row.key ? { ...item, target: event.target.value } : item,
                            ),
                          )
                        }
                        placeholder="Target"
                        disabled={editorPending}
                        className="hp-input"
                      />
                      <label className="sr-only" htmlFor={`tpl-unit-${row.key}`}>
                        Unit {index + 1}
                      </label>
                      <select
                        id={`tpl-unit-${row.key}`}
                        value={row.unit}
                        onChange={(event) =>
                          setEditorRows((rows) =>
                            rows.map((item) =>
                              item.key === row.key ? { ...item, unit: event.target.value } : item,
                            ),
                          )
                        }
                        disabled={editorPending}
                        className="hp-input"
                      >
                        {[...new Set([row.unit, ...QUEST_UNITS])].map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setEditorRows((rows) => rows.filter((item) => item.key !== row.key))
                        }
                        disabled={editorPending || editorRows.length <= 1}
                        aria-label={`Remove requirement ${index + 1}`}
                        className="hp-btn hp-btn-danger h-11 w-11 px-0"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditorRows((rows) => [
                        ...rows,
                        {
                          key: rowKeyRef.current++,
                          exercise: "",
                          target: "10",
                          unit: "reps",
                        },
                      ])
                    }
                    disabled={editorPending || editorRows.length >= 12}
                    className="hp-btn hp-btn-ghost"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    Add requirement
                  </button>
                  <button
                    type="button"
                    onClick={openEditor}
                    disabled={editorPending}
                    className="hp-btn hp-btn-ghost"
                  >
                    <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    Reset
                  </button>
                  <button type="submit" disabled={editorPending} className="hp-btn hp-btn-gold">
                    <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    {editorPending ? "Saving…" : "Save template"}
                  </button>
                </div>
                {editorError ? (
                  <p role="alert" className="hunter-mono text-[11px] text-[#FF8A95]">
                    {editorError}
                  </p>
                ) : null}
                </form>
              </>
            )}
          </SystemPanel>
        </div>
      </div>

      <AnimatePresence>
        {clearedEvent ? (
          <QuestClearOverlay
            key="quest-cleared"
            xp={clearedEvent.xp}
            title={clearedEvent.title}
            onClose={() => setClearedEvent(null)}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
