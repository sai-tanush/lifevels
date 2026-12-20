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
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import type { Rank } from "@/lib/xp";
import { incrementQuestAction, updateTemplateAction } from "@/app/(hunter)/gym/actions";
import { SystemPanel } from "./system-panel";
import { XPBar } from "./xp-bar";
import { RankBadge } from "./rank-badge";
import { useHunterSystem } from "./system-provider";
import { claimOnceKey, questLabel, questNoticeForState, questNoticeKey } from "./notices";
import { formatNumber } from "./format";
import type {
  DailyTemplateClient,
  DungeonViewClient,
  QuestViewClient,
} from "./types";

const QUEST_UNITS = ["reps", "km", "min", "sec"] as const;

function dungeonHeadline(dungeon: DungeonViewClient): string {
  const row = dungeon.rows[0];
  if (!row) return dungeon.quest.title;
  const req = row.requirement;
  if (req.exercise === "Total Volume") {
    return `Week dungeon: ${formatNumber(req.target)} kg volume`;
  }
  if (req.exercise === "Sessions") {
    return `Week dungeon: ${req.target} session${req.target === 1 ? "" : "s"}`;
  }
  return `Week dungeon: ${formatNumber(req.target)} ${req.unit} ${req.exercise}`;
}

function dungeonRequirementLabel(dungeon: DungeonViewClient): string {
  const row = dungeon.rows[0];
  if (!row) return "";
  if (row.requirement.exercise === "Total Volume") return "Total volume lifted this week";
  if (row.requirement.exercise === "Sessions") return "Workout sessions this week";
  return row.requirement.exercise;
}

function StatusTag({
  status,
}: {
  status: "active" | "cleared" | "failed";
}) {
  const style =
    status === "cleared"
      ? { color: "#4ADE80", border: "rgba(74,222,128,0.6)", bg: "rgba(74,222,128,0.1)" }
      : status === "failed"
        ? { color: "#FF8A95", border: "rgba(255,77,94,0.6)", bg: "rgba(255,77,94,0.1)" }
        : { color: "#F5C451", border: "rgba(245,196,81,0.6)", bg: "rgba(245,196,81,0.08)" };
  const label = status === "cleared" ? "Cleared" : status === "failed" ? "Failed" : "Active";
  return (
    <span
      className="hunter-mono inline-flex h-7 items-center border px-2 text-[10px] uppercase tracking-[0.14em]"
      style={{ color: style.color, borderColor: style.border, backgroundColor: style.bg }}
    >
      {label}
    </span>
  );
}

function QuestClearOverlay({
  xp,
  title,
  onClose,
}: {
  xp: number;
  title: string;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  React.useEffect(() => {
    const timer = window.setTimeout(() => closeRef.current(), 1900);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") closeRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <motion.div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-[#05070F]/85 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Daily quest cleared"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0.12 : 0.22 }}
    >
      <motion.div
        className="hp-panel hp-panel-gold w-full max-w-[420px] text-center"
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: [0.94, 1.02, 1] }}
        transition={
          reduceMotion ? { duration: 0.12 } : { duration: 0.5, ease: [0.22, 1, 0.36, 1] }
        }
      >
        <p className="hunter-mono text-[10.5px] uppercase tracking-[0.24em] text-[#F5C451]">
          System Notification
        </p>
        <h2 className="hunter-display mt-2 text-[clamp(30px,9vw,44px)] leading-none font-bold text-[#F5C451]">
          Quest Cleared
        </h2>
        <p className="hunter-mono mt-3 text-[12px] text-[#DCEBFF]">{title}</p>
        <p className="hunter-mono mt-2 text-[18px] font-bold text-[#F5C451]">
          +{xp.toLocaleString("en-IN")} XP
        </p>
        <p className="hunter-mono mt-4 text-[9.5px] uppercase tracking-[0.16em] text-[#8FA9CC]/75">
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
  const { notify } = useHunterSystem();
  const router = useRouter();
  const [quest, setQuest] = React.useState<QuestViewClient | null>(initialQuest);
  const [pendingIndex, setPendingIndex] = React.useState<number | null>(null);
  const [customAmounts, setCustomAmounts] = React.useState<Record<number, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [clearedEvent, setClearedEvent] = React.useState<{ xp: number; title: string } | null>(
    null,
  );
  const [currentTemplate, setCurrentTemplate] =
    React.useState<DailyTemplateClient>(template);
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
  const initialRowsLeft = initialQuest
    ? initialQuest.rows.filter((row) => !row.done).length
    : 0;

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
  }, [
    initialLabel,
    initialRewardXp,
    initialRowsLeft,
    initialStatus,
    notify,
    today,
  ]);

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
    const optimisticPercent = Math.round(
      (optimisticRows.reduce(
        (sum, item) => sum + (item.target <= 0 ? 1 : Math.min(1, item.current / item.target)),
        0,
      ) /
        Math.max(1, optimisticRows.length)) *
        100,
    );
    setQuest({ ...quest, rows: optimisticRows, percent: optimisticPercent });

    void incrementQuestAction({ questId: quest.quest.id, index, amount })
      .then((result) => {
        if (!result.ok || !result.view) {
          setQuest(previous);
          setError(result.error ?? "Could not update the quest.");
          return;
        }
        setQuest(result.view);
        setCustomAmounts((current) => ({ ...current, [index]: "" }));
        if (result.cleared) {
          claimOnceKey(questNoticeKey(result.view.quest.date, "cleared"));
          setClearedEvent({ xp: result.xpGained, title: result.view.quest.title });
          notify({
            title: "Quest Cleared",
            message: `DAILY QUEST: ${questLabel(result.view.quest.title)} cleared. +${result.xpGained} XP banked.`,
            tone: "success",
            autoDismissMs: 3600,
          });
          router.refresh();
        }
      })
      .catch(() => {
        setQuest(previous);
        setError("Could not update the quest.");
      })
      .finally(() => setPendingIndex(null));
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
          title: "Template saved",
          message: `${result.template.title} updated. New targets apply from the next quest generation.`,
          tone: "success",
          autoDismissMs: 3200,
        });
        router.refresh();
      })
      .catch(() => setEditorError("Could not save the template."))
      .finally(() => setEditorPending(false));
  };

  const activeQuest = quest;
  const label = activeQuest ? questLabel(activeQuest.quest.title) : "Strength Training";
  const status = activeQuest?.quest.status ?? "active";

  return (
    <div className="space-y-6">
      {activeQuest ? (
        <SystemPanel
          eyebrow="Daily Quest"
          title={`Daily Quest: ${label} has arrived`}
          tone={status === "cleared" ? "gold" : status === "failed" ? "danger" : "cyan"}
          headerRight={<StatusTag status={status} />}
        >
          {status === "active" ? (
            <p className="hunter-mono mb-4 text-[11px] leading-relaxed text-[#8FA9CC]">
              Completions logged in the workout logger fill these automatically. Tap a quick
              increment to log progress by hand.
            </p>
          ) : status === "cleared" ? (
            <div className="mb-4 border border-[#4ADE80]/35 bg-[#4ADE80]/8 px-3 py-2.5">
              <p className="hunter-mono flex items-center gap-2 text-[11px] text-[#4ADE80]">
                <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                Quest cleared · +{activeQuest.quest.rewardXp} XP banked
              </p>
            </div>
          ) : (
            <div className="mb-4 border border-[#FF4D5E]/35 bg-[#FF4D5E]/8 px-3 py-2.5">
              <p className="hunter-mono text-[11px] text-[#FF8A95]">
                Quest failed · −{activeQuest.quest.penaltyXp} XP · Streak reset · Penalty Zone active
              </p>
            </div>
          )}

          <div className="mb-4">
            <XPBar
              value={activeQuest.percent}
              max={100}
              label="Quest progress"
              valueLabel={`${activeQuest.percent}%`}
              color={
                status === "cleared" ? "#4ADE80" : status === "failed" ? "#FF4D5E" : "#3FA9FF"
              }
              height={10}
            />
          </div>

          <ul className="space-y-3">
            {activeQuest.rows.map((row) => {
              const unit = row.requirement.unit;
              const rowPending = pendingIndex === row.index;
              const customValue = customAmounts[row.index] ?? "";
              return (
                <li
                  key={row.index}
                  className="border border-[#3FA9FF]/18 bg-[#05070F]/55 p-3 md:p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0">
                      <p className="hunter-display text-[16px] leading-tight font-semibold text-[#DCEBFF] md:text-[17px]">
                        {row.requirement.exercise}
                      </p>
                      <p className="hunter-mono mt-1 text-[10px] leading-relaxed text-[#8FA9CC]">
                        {row.auto > 0
                          ? `Auto from sets: ${formatNumber(row.auto)} ${unit}`
                          : "No matching sets logged yet"}
                        {row.manual > 0 ? ` · Manual: ${formatNumber(row.manual)} ${unit}` : ""}
                      </p>
                    </div>
                    <p className="hunter-mono shrink-0 text-[14px] font-bold text-[#DCEBFF]">
                      <span style={{ color: row.done ? "#4ADE80" : "#DCEBFF" }}>
                        {formatNumber(row.current)}
                      </span>
                      <span className="text-[#8FA9CC]">
                        {" "}
                        / {formatNumber(row.target)} {unit}
                      </span>
                    </p>
                  </div>

                  <XPBar
                    value={row.current}
                    max={row.target}
                    hideLabels
                    color={row.done ? "#4ADE80" : "#3FA9FF"}
                    height={7}
                    className="mt-2.5"
                  />

                  {status === "active" ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleIncrement(row.index, 10)}
                        disabled={pendingIndex !== null || row.done}
                        className="hp-btn hp-btn-ghost px-3"
                      >
                        +10
                      </button>
                      <button
                        type="button"
                        onClick={() => handleIncrement(row.index, 25)}
                        disabled={pendingIndex !== null || row.done}
                        className="hp-btn hp-btn-ghost px-3"
                      >
                        +25
                      </button>
                      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
                        <input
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
                          disabled={pendingIndex !== null || row.done}
                          placeholder="Custom"
                          aria-label={`Custom amount for ${row.requirement.exercise}`}
                          className="hp-input h-11 w-[94px] min-w-0 px-2 text-center"
                        />
                        <button
                          type="button"
                          onClick={() => handleIncrement(row.index, Number(customValue))}
                          disabled={
                            pendingIndex !== null || row.done || customValue.trim() === ""
                          }
                          className="hp-btn px-3"
                        >
                          Add
                        </button>
                      </div>
                      {rowPending ? (
                        <span className="hunter-mono text-[10px] uppercase tracking-[0.12em] text-[#3FA9FF]">
                          Syncing…
                        </span>
                      ) : row.done ? (
                        <span className="hunter-mono flex items-center gap-1 text-[10px] uppercase tracking-[0.12em] text-[#4ADE80]">
                          <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                          Complete
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="border border-[#F5C451]/30 bg-[#F5C451]/6 px-3 py-2.5">
              <span className="hp-label text-[#F5C451]">Reward</span>
              <p className="hunter-mono mt-1 text-[12px] text-[#F5C451]">
                +{activeQuest.quest.rewardXp} XP on clear
              </p>
            </div>
            <div className="border border-[#FF4D5E]/30 bg-[#FF4D5E]/6 px-3 py-2.5">
              <span className="hp-label text-[#FF8A95]">Penalty</span>
              <p className="hunter-mono mt-1 text-[12px] text-[#FF8A95]">
                −{activeQuest.quest.penaltyXp} XP · Penalty Zone · streak reset
              </p>
            </div>
          </div>

          {error ? (
            <p role="alert" className="hunter-mono mt-3 text-[11px] text-[#FF8A95]">
              {error}
            </p>
          ) : null}

          <div className="hp-divider my-5" />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="hunter-mono text-[10.5px] text-[#8FA9CC]">
              Rollover at midnight · Asia/Kolkata
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/gym/log" className="hp-btn hp-btn-ghost">
                Log sets to auto-fill
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </SystemPanel>
      ) : (
        <SystemPanel eyebrow="Daily Quest" title="No quest generated">
          <p className="hunter-mono text-[12px] text-[#8FA9CC]">
            Reload once to generate today&apos;s quest from the template below.
          </p>
        </SystemPanel>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div>
            <h2 className="hunter-display text-[20px] leading-tight font-bold text-[#DCEBFF]">
              Weekly Dungeons
            </h2>
            <p className="hunter-mono mt-1 text-[10.5px] text-[#8FA9CC]">
              Gates open when the weekly target is reached · +500 XP each
            </p>
          </div>
          <span className="hunter-mono text-[10.5px] text-[#8FA9CC]">
            {formatNumber(weekVolumeKg)} kg · {weekSessions} session
            {weekSessions === 1 ? "" : "s"} this week
          </span>
        </div>

        {dungeons.length === 0 ? (
          <SystemPanel tone="quiet">
            <p className="hunter-mono text-[12px] text-[#8FA9CC]">
              No dungeons generated for this week yet.
            </p>
          </SystemPanel>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {dungeons.map((dungeon) => {
              const row = dungeon.rows[0];
              const cleared = dungeon.quest.status === "cleared";
              return (
                <SystemPanel
                  key={dungeon.quest.id}
                  eyebrow={`Week ${dungeon.weekStart.slice(5)} → ${dungeon.weekEnd.slice(5)}`}
                  title={dungeonHeadline(dungeon)}
                  tone={cleared ? "gold" : "cyan"}
                  headerRight={<StatusTag status={dungeon.quest.status} />}
                >
                  <p className="hunter-mono text-[10.5px] text-[#8FA9CC]">
                    {dungeonRequirementLabel(dungeon)}
                  </p>
                  {row ? (
                    <>
                      <div className="mt-3">
                        <XPBar
                          value={row.current}
                          max={row.target}
                          label="Gate progress"
                          valueLabel={`${formatNumber(row.current)} / ${formatNumber(row.target)} ${row.requirement.unit}`}
                          color={cleared ? "#F5C451" : "#3FA9FF"}
                          height={9}
                        />
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="hunter-mono text-[10.5px] font-bold text-[#F5C451]">
                          +{dungeon.quest.rewardXp} XP
                        </span>
                        <span className="hunter-mono text-[10px] uppercase tracking-[0.12em] text-[#8FA9CC]">
                          {cleared
                            ? "Gate cleared"
                            : row.done
                              ? "Gate open"
                              : `${formatNumber(Math.max(0, row.target - row.current))} ${row.requirement.unit} to open`}
                        </span>
                      </div>
                    </>
                  ) : null}
                </SystemPanel>
              );
            })}
          </div>
        )}
      </section>

      <SystemPanel
        eyebrow="Configuration"
        title="Daily Quest Template"
        headerRight={
          editorOpen ? (
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="hp-btn hp-btn-ghost !min-h-11"
            >
              <ChevronUp className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Close editor
            </button>
          ) : (
            <button
              type="button"
              onClick={openEditor}
              className="hp-btn hp-btn-ghost !min-h-11"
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
          <span className="flex items-center gap-2">
            <span className="hp-label">Current rank</span>
            <RankBadge rank={rank} size="sm" />
            <span className="hunter-mono text-[10.5px] text-[#8FA9CC]">
              {rankTitle} ×{rankScale} targets
            </span>
          </span>
        </div>

        {!editorOpen ? (
          <>
            <ul className="mt-4 flex flex-wrap gap-2">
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
            <p className="hunter-mono mt-3 text-[10.5px] leading-relaxed text-[#8FA9CC]">
              Base targets are scaled by rank when a quest is generated. Changes apply from the
              next daily generation.
            </p>
          </>
        ) : (
          <form onSubmit={handleSaveTemplate} className="mt-4 space-y-4">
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
                          item.key === row.key ? { ...item, exercise: event.target.value } : item,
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
        )}
      </SystemPanel>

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
