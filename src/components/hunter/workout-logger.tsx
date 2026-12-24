"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Dumbbell, Play, Plus, Search, Square, Trash2 } from "lucide-react";
import type { Rank } from "@/lib/xp";
import { formatDate } from "@/lib/dates";
import {
  DISTANCE_RANGE_MESSAGE,
  DURATION_RANGE_MESSAGE,
  IMPLAUSIBLE_SET_NOTE,
  REPS_RANGE_MESSAGE,
  WEIGHT_RANGE_MESSAGE,
  isPlausibleSet,
  validateGymSetValues,
} from "@/lib/gym-limits";
import type { RecentWorkout, WorkoutSummary } from "@/server/services/gym";
import {
  addSetAction,
  discardWorkoutAction,
  finishWorkoutAction,
  removeSetAction,
  startWorkoutAction,
} from "@/app/(hunter)/gym/actions";
import { SystemPanel } from "./system-panel";
import { StatChip } from "./stat-chip";
import { StatusTag } from "./status-tag";
import { playCue } from "./sound";
import { CountUp } from "./count-up";
import { LevelUpOverlay } from "./level-up-overlay";
import { RankUpOverlay } from "./rank-up-overlay";
import { useHunterSystem } from "./system-provider";
import { METRIC_LABELS, formatMetricValue, formatNumber, formatSetSummary } from "./format";
import { FromStravaBadge, useStravaImportMarks } from "./strava-badge";
import { STAT_KEYS, type SetRowClient, type StatKey, type WorkoutClient } from "./types";

type ExerciseProp = {
  id: string;
  name: string;
  muscleGroup: string;
  stat: string;
};

type TemplateProp = {
  key: string;
  name: string;
  type: string;
  exercises: string[];
};

type ActiveState = {
  workout: WorkoutClient;
  sets: SetRowClient[];
};

function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function isCardioGroup(muscleGroup: string | null | undefined): boolean {
  return muscleGroup === "cardio";
}

function isMobilityGroup(muscleGroup: string | null | undefined): boolean {
  return muscleGroup === "mobility";
}

function NumberStepper({
  id,
  label,
  value,
  onChange,
  step,
  min = 0,
  placeholder,
  disabled = false,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  step: number;
  min?: number;
  placeholder?: string;
  disabled?: boolean;
  hint?: string;
}) {
  const numeric = value.trim() === "" ? null : Number(value);
  const atMin = numeric !== null && Number.isFinite(numeric) && numeric <= min;
  const adjust = (direction: 1 | -1) => {
    const base = numeric !== null && Number.isFinite(numeric) ? numeric : min > 0 ? min - step : 0;
    const next = Math.max(min, Math.round((base + direction * step) * 100) / 100);
    onChange(String(next));
  };
  return (
    <div className="set-stepper">
      <label htmlFor={id} className="hp-label set-stepper-label">
        {label}
        {hint ? <span className="normal-case opacity-70"> — {hint}</span> : null}
      </label>
      <div className="set-stepper-row">
        <button
          type="button"
          onClick={() => adjust(-1)}
          disabled={disabled || numeric === null || atMin}
          aria-label={`Decrease ${label}`}
          className="hp-btn hp-btn-ghost set-stepper-btn"
        >
          <span aria-hidden="true">−</span>
        </button>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          placeholder={placeholder}
          className="hp-input set-stepper-input"
        />
        <button
          type="button"
          onClick={() => adjust(1)}
          disabled={disabled}
          aria-label={`Increase ${label}`}
          className="hp-btn hp-btn-ghost set-stepper-btn"
        >
          +
        </button>
      </div>
    </div>
  );
}

function RestTimerRing({
  remaining,
  duration,
  onExtend,
  onSkip,
  onSelectDuration,
}: {
  remaining: number;
  duration: number;
  onExtend: () => void;
  onSkip: () => void;
  onSelectDuration: (seconds: number) => void;
}) {
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(1, remaining / Math.max(1, duration)));
  const dashOffset = circumference * (1 - progress);
  return (
    <SystemPanel className="rest-panel" aria-label="Rest timer">
      <div className="rest-ring">
        <svg viewBox="0 0 72 72" className="rest-ring-svg" aria-hidden="true">
          <circle cx="36" cy="36" r={radius} className="rest-ring-track" />
          <circle
            cx="36"
            cy="36"
            r={radius}
            className="rest-ring-progress"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <span className="rest-ring-time hunter-mono">{formatElapsed(remaining)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <span className="hp-label block">Rest timer</span>
        <p className="hunter-mono mt-1 text-[11px] text-[#8FA9CC]">
          Recover before the next set.
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {[60, 90, 120].map((seconds) => (
            <button
              key={seconds}
              type="button"
              className="hp-chip"
              data-active={duration === seconds}
              onClick={() => onSelectDuration(seconds)}
            >
              {seconds}s
            </button>
          ))}
          <button type="button" onClick={onExtend} className="hp-btn hp-btn-ghost hp-btn-sm px-3">
            +15s
          </button>
          <button type="button" onClick={onSkip} className="hp-btn hp-btn-ghost hp-btn-sm px-3">
            Skip
          </button>
        </div>
      </div>
    </SystemPanel>
  );
}

export function WorkoutLogger({
  exercises,
  initialActive,
  templates,
  muscleLabels,
  workoutTypes,
  recent,
  initialPlayer,
}: {
  exercises: ExerciseProp[];
  initialActive: ActiveState | null;
  templates: TemplateProp[];
  muscleLabels: Record<string, string>;
  workoutTypes: readonly string[];
  recent: RecentWorkout[];
  initialPlayer: { level: number; rank: Rank };
}) {
  const router = useRouter();
  const { notify, haptic } = useHunterSystem();
  const recentIds = React.useMemo(() => recent.map((workout) => workout.id), [recent]);
  const stravaMarks = useStravaImportMarks(recentIds);

  const [active, setActive] = React.useState<ActiveState | null>(initialActive);
  const [suggested, setSuggested] = React.useState<string[]>([]);
  const [now, setNow] = React.useState<number | null>(null);
  const [search, setSearch] = React.useState("");
  const [muscleFilter, setMuscleFilter] = React.useState<string>("all");
  const [selectedExerciseId, setSelectedExerciseId] = React.useState<string | null>(null);
  const [repsInput, setRepsInput] = React.useState("");
  const [weightInput, setWeightInput] = React.useState("");
  const [distanceInput, setDistanceInput] = React.useState("");
  const [minutesInput, setMinutesInput] = React.useState("");
  const [restEndsAt, setRestEndsAt] = React.useState<number | null>(null);
  const [restDuration, setRestDuration] = React.useState(90);
  const [prSetIds, setPrSetIds] = React.useState<string[]>([]);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [setInputError, setSetInputError] = React.useState<string | null>(null);
  const [summary, setSummary] = React.useState<WorkoutSummary | null>(null);
  const [discardConfirm, setDiscardConfirm] = React.useState(false);
  const [startType, setStartType] = React.useState<string>(workoutTypes[0] ?? "strength");
  const [baseline, setBaseline] = React.useState(initialPlayer);
  const [levelUp, setLevelUp] = React.useState<{
    open: boolean;
    level: number;
    rank: Rank;
    rankUp: boolean;
    previousRank?: Rank;
  } | null>(null);

  React.useEffect(() => {
    if (!active && !summary) setBaseline(initialPlayer);
  }, [initialPlayer, active, summary]);

  React.useEffect(() => {
    if (!active && !restEndsAt) return;
    setNow(Date.now());
    const interval = window.setInterval(() => {
      const stamp = Date.now();
      setNow(stamp);
      setRestEndsAt((current) => (current && stamp >= current ? null : current));
    }, 500);
    return () => window.clearInterval(interval);
  }, [active, restEndsAt]);

  const muscleKeys = React.useMemo(() => Object.keys(muscleLabels), [muscleLabels]);

  const sessionTypeOptions = React.useMemo(() => {
    const preferred = ["strength", "cardio", "mobility"].filter((type) =>
      workoutTypes.includes(type),
    );
    return preferred.length > 0 ? preferred : [...workoutTypes].slice(0, 3);
  }, [workoutTypes]);

  const filteredExercises = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return exercises.filter((exercise) => {
      if (muscleFilter !== "all" && exercise.muscleGroup !== muscleFilter) return false;
      if (!query) return true;
      return (
        exercise.name.toLowerCase().includes(query) ||
        (muscleLabels[exercise.muscleGroup] ?? "").toLowerCase().includes(query)
      );
    });
  }, [exercises, muscleFilter, search, muscleLabels]);

  const selectedExercise = exercises.find((exercise) => exercise.id === selectedExerciseId) ?? null;

  const lastSetForSelected = React.useMemo(() => {
    if (!active || !selectedExerciseId) return null;
    for (let index = active.sets.length - 1; index >= 0; index -= 1) {
      if (active.sets[index]?.exerciseId === selectedExerciseId) return active.sets[index];
    }
    return null;
  }, [active, selectedExerciseId]);

  const elapsedSeconds =
    active && now !== null
      ? Math.max(0, Math.floor((now - new Date(active.workout.createdAt).getTime()) / 1000))
      : 0;

  const restRemaining =
    restEndsAt !== null && now !== null ? Math.max(0, Math.ceil((restEndsAt - now) / 1000)) : null;

  const sessionVolume = active
    ? Math.round(
        active.sets.reduce(
          (sum, set) => sum + (isPlausibleSet(set) ? (set.reps ?? 0) * (set.weightKg ?? 0) : 0),
          0,
        ),
      )
    : 0;

  const exerciseCount = active
    ? new Set(active.sets.map((set) => set.exerciseId ?? set.exerciseName)).size
    : 0;

  const selectedSets = React.useMemo(() => {
    if (!active || !selectedExerciseId) return [];
    return active.sets.filter((set) => set.exerciseId === selectedExerciseId);
  }, [active, selectedExerciseId]);

  const groupedSets = React.useMemo(() => {
    const groups: Array<{ key: string; exerciseName: string; sets: SetRowClient[] }> = [];
    for (const set of active?.sets ?? []) {
      const key = set.exerciseId ?? set.exerciseName;
      let group = groups.find((item) => item.key === key);
      if (!group) {
        group = { key, exerciseName: set.exerciseName, sets: [] };
        groups.push(group);
      }
      group.sets.push(set);
    }
    return groups;
  }, [active]);

  const prefillFromSet = (set: SetRowClient | null) => {
    if (!set) {
      setRepsInput("");
      setWeightInput("");
      setDistanceInput("");
      setMinutesInput("");
      return;
    }
    setRepsInput(set.reps != null && set.reps > 0 ? String(set.reps) : "");
    setWeightInput(set.weightKg != null && set.weightKg > 0 ? String(set.weightKg) : "");
    setDistanceInput(set.distanceKm != null && set.distanceKm > 0 ? String(set.distanceKm) : "");
    setMinutesInput(
      set.durationSec != null && set.durationSec > 0
        ? String(Math.round((set.durationSec / 60) * 10) / 10)
        : "",
    );
  };

  React.useEffect(() => {
    if (!active || selectedExerciseId) return;
    const last = [...active.sets].reverse().find((set) => set.exerciseId);
    if (!last?.exerciseId) return;
    setSelectedExerciseId(last.exerciseId);
    prefillFromSet(last);
  }, [active, selectedExerciseId]);

  const selectExercise = (exerciseId: string) => {
    setSelectedExerciseId(exerciseId);
    setError(null);
    setSetInputError(null);
    const last = active
      ? ([...active.sets].reverse().find((set) => set.exerciseId === exerciseId) ?? null)
      : null;
    prefillFromSet(last);
  };

  const startRest = () => {
    setRestEndsAt(Date.now() + restDuration * 1000);
  };

  const handleStart = (template: TemplateProp | null) => {
    if (pending) return;
    setPending(true);
    setError(null);
    void startWorkoutAction({
      type: template?.type ?? startType,
      templateKey: template?.key,
    })
      .then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setSummary(null);
        setSetInputError(null);
        setActive({ workout: result.workout, sets: [] });
        setSuggested(result.suggested);
        setPrSetIds([]);
        setRestEndsAt(null);
        setDiscardConfirm(false);
        setSearch("");
        setMuscleFilter("all");
        window.scrollTo(0, 0);
        const firstSuggested = result.suggested.find((name) =>
          exercises.some((exercise) => exercise.name === name),
        );
        if (firstSuggested) {
          const match = exercises.find((exercise) => exercise.name === firstSuggested);
          if (match) selectExercise(match.id);
        } else {
          setSelectedExerciseId(null);
          prefillFromSet(null);
        }
      })
      .catch(() => setError("Could not start the workout."))
      .finally(() => setPending(false));
  };

  const notifyFromResult = (
    exerciseName: string,
    result: {
      prs: Array<{ metric: string; value: number; previous: number | null }>;
      xpGained: number;
      questCleared: boolean;
      dungeonsCleared: string[];
    },
  ) => {
    for (const pr of result.prs) {
      const label = METRIC_LABELS[pr.metric] ?? pr.metric;
      notify({
        title: "Personal Record",
        message: `[New record — ${exerciseName}: ${label} ${formatMetricValue(pr.metric, pr.value)}.]`,
        tone: "success",
        autoDismissMs: 4000,
      });
    }
    if (result.questCleared) {
      haptic("clear");
      notify({
        title: "Quest Cleared",
        message: "[You have completed the Daily Quest.]",
        tone: "success",
        cue: "clear",
        autoDismissMs: 4000,
      });
    }
    for (const dungeon of result.dungeonsCleared) {
      haptic("clear");
      notify({
        title: "Dungeon Cleared",
        message: `[Dungeon cleared: ${dungeon}.]`,
        tone: "success",
        cue: "clear",
        autoDismissMs: 4000,
      });
    }
  };

  const handleAddSet = () => {
    if (!active || !selectedExercise || pending) return;
    let payload: {
      reps?: number | null;
      weightKg?: number | null;
      durationSec?: number | null;
      distanceKm?: number | null;
    };
    if (isCardioGroup(selectedExercise.muscleGroup)) {
      const km = distanceInput.trim() === "" ? 0 : Number(distanceInput);
      const minutes = minutesInput.trim() === "" ? 0 : Number(minutesInput);
      if (!Number.isFinite(km) || km < 0) {
        setSetInputError(DISTANCE_RANGE_MESSAGE);
        return;
      }
      if (!Number.isFinite(minutes) || minutes < 0) {
        setSetInputError(DURATION_RANGE_MESSAGE);
        return;
      }
      if (km <= 0 && minutes <= 0) {
        setSetInputError("Enter distance in km or minutes.");
        return;
      }
      payload = {
        distanceKm: km > 0 ? km : null,
        durationSec: minutes > 0 ? Math.round(minutes * 60) : null,
      };
    } else if (isMobilityGroup(selectedExercise.muscleGroup)) {
      const minutes = minutesInput.trim() === "" ? 0 : Number(minutesInput);
      if (!Number.isFinite(minutes) || minutes < 0) {
        setSetInputError(DURATION_RANGE_MESSAGE);
        return;
      }
      if (minutes <= 0) {
        setSetInputError("Enter minutes for the mobility hold.");
        return;
      }
      payload = { durationSec: Math.round(minutes * 60) };
    } else {
      const repsRaw = repsInput.trim();
      const weightRaw = weightInput.trim();
      if (repsRaw === "") {
        setSetInputError("Enter reps for the set.");
        return;
      }
      const reps = Number(repsRaw);
      const weight = weightRaw === "" ? 0 : Number(weightRaw);
      if (!Number.isFinite(reps)) {
        setSetInputError(REPS_RANGE_MESSAGE);
        return;
      }
      if (!Number.isFinite(weight) || weight < 0) {
        setSetInputError(WEIGHT_RANGE_MESSAGE);
        return;
      }
      payload = {
        reps: Math.round(reps),
        weightKg: weight > 0 ? weight : null,
      };
    }

    const limitError = validateGymSetValues(payload);
    if (limitError) {
      setSetInputError(limitError);
      return;
    }

    setError(null);
    setSetInputError(null);
    setPending(true);
    void addSetAction({
      workoutId: active.workout.id,
      exerciseId: selectedExercise.id,
      ...payload,
    })
      .then((result) => {
        if (!result.ok) {
          setSetInputError(result.error);
          return;
        }
        setActive((current) => (current ? { ...current, sets: result.sets } : current));
        if (result.prs.length > 0) {
          setPrSetIds((current) =>
            current.includes(result.setId) ? current : [...current, result.setId],
          );
        }
        notifyFromResult(selectedExercise.name, result);
        startRest();
      })
      .catch(() => setSetInputError("Could not add the set."))
      .finally(() => setPending(false));
  };

  const handleRepeatSet = (set: SetRowClient) => {
    if (!active || pending || !set.exerciseId) return;
    setError(null);
    setSetInputError(null);
    setPending(true);
    void addSetAction({
      workoutId: active.workout.id,
      exerciseId: set.exerciseId,
      reps: set.reps,
      weightKg: set.weightKg,
      durationSec: set.durationSec,
      distanceKm: set.distanceKm,
    })
      .then((result) => {
        if (!result.ok) {
          setSetInputError(result.error);
          return;
        }
        setActive((current) => (current ? { ...current, sets: result.sets } : current));
        if (result.prs.length > 0) {
          setPrSetIds((current) =>
            current.includes(result.setId) ? current : [...current, result.setId],
          );
        }
        notifyFromResult(set.exerciseName, result);
        startRest();
      })
      .catch(() => setSetInputError("Could not add the set."))
      .finally(() => setPending(false));
  };

  const handleRemoveSet = (setId: string) => {
    if (!active || pending) return;
    setError(null);
    setPending(true);
    void removeSetAction({ workoutId: active.workout.id, setId })
      .then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setActive((current) => (current ? { ...current, sets: result.sets } : current));
        setPrSetIds((current) => current.filter((id) => id !== setId));
      })
      .catch(() => setError("Could not remove the set."))
      .finally(() => setPending(false));
  };

  const handleDiscard = () => {
    if (!active || pending) return;
    setError(null);
    setPending(true);
    void discardWorkoutAction({ workoutId: active.workout.id })
      .then((result) => {
        if (!result.ok) {
          setError(result.error ?? "Could not discard the workout.");
          return;
        }
        setActive(null);
        setSuggested([]);
        setSelectedExerciseId(null);
        setRestEndsAt(null);
        setPrSetIds([]);
        setDiscardConfirm(false);
        prefillFromSet(null);
        window.scrollTo(0, 0);
        router.refresh();
      })
      .catch(() => setError("Could not discard the workout."))
      .finally(() => setPending(false));
  };

  const handleFinish = () => {
    if (!active || pending) return;
    setError(null);
    setPending(true);
    void finishWorkoutAction({ workoutId: active.workout.id })
      .then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        const { summary: finished } = result;
        setSummary(finished);
        setActive(null);
        setSuggested([]);
        setSelectedExerciseId(null);
        setRestEndsAt(null);
        setPrSetIds([]);
        setDiscardConfirm(false);
        prefillFromSet(null);
        window.scrollTo(0, 0);

        const leveled = finished.levelAfter > baseline.level;
        const rankedUp = finished.rankAfter !== baseline.rank;
        setBaseline({ level: finished.levelAfter, rank: finished.rankAfter });
        if (leveled || rankedUp) {
          haptic("levelup");
          playCue("levelup");
          setLevelUp({
            open: true,
            level: finished.levelAfter,
            rank: finished.rankAfter,
            rankUp: rankedUp,
            previousRank: finished.rankBefore,
          });
        }
        for (const achievement of finished.achievements) {
          notify({
            title: "Achievement Unlocked",
            message: `[Achievement unlocked: ${achievement.name}.]`,
            tone: "success",
            autoDismissMs: 4000,
          });
        }
        if (rankedUp) {
          notify({
            title: "Rank Up",
            message: `[Rank ${finished.rankAfter} attained. New title unlocked.]`,
            tone: "warn",
            playSound: false,
            autoDismissMs: 4000,
          });
        }
        router.refresh();
      })
      .catch(() => setError("Could not finish the workout."))
      .finally(() => setPending(false));
  };

  const handleLogAnother = () => {
    setSummary(null);
    setError(null);
    router.refresh();
  };

  if (summary) {
    const statGains = summary.statGains as Partial<Record<StatKey, number>>;
    return (
      <div className="mx-auto w-full max-w-[820px] space-y-5">
        <SystemPanel
          eyebrow="Workout Complete"
          title="Session Summary"
          tone="gold"
          headerRight={
            <span className="hunter-mono text-[22px] leading-none font-bold text-[#F5C451]">
              +<CountUp value={summary.xpTotal} /> XP
            </span>
          }
        >
          <p className="sys-msg" data-tone="gold">
            [Workout complete. Rewards have been recorded.]
          </p>
          <p className="hunter-mono mt-1 text-[11px] text-[#8FA9CC]">
            {formatDate(summary.date)} · {summary.setCount} set
            {summary.setCount === 1 ? "" : "s"} logged
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Duration", value: `${summary.durationMin} min` },
              {
                label: "Volume",
                value: summary.volumeKg > 0 ? `${formatNumber(summary.volumeKg)} kg` : "Bodyweight",
              },
              { label: "Sets", value: formatNumber(summary.setCount) },
              {
                label: "XP gained",
                value: (
                  <>
                    +<CountUp value={summary.xpTotal} />
                  </>
                ),
              },
            ].map((tile) => (
              <StatChip key={tile.label} label={tile.label} value={tile.value} />
            ))}
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <p className="hp-label mb-2">XP breakdown</p>
              <ul className="space-y-1.5">
                {[
                  { label: "Workout", xp: summary.workoutXp },
                  { label: "Quest", xp: summary.questXp },
                  { label: "Dungeon", xp: summary.dungeonXp },
                  { label: "Personal records", xp: summary.prXp },
                ]
                  .filter((item) => item.xp > 0 || item.label === "Workout")
                  .map((item) => (
                    <li
                      key={item.label}
                      className="hunter-mono flex items-center justify-between gap-3 border border-[#3FA9FF]/12 bg-[#05070F]/40 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="text-[#8FA9CC]">{item.label}</span>
                      <span style={{ color: item.xp > 0 ? "#F5C451" : "#8FA9CC" }}>
                        +<CountUp value={item.xp} /> XP
                      </span>
                    </li>
                  ))}
              </ul>
            </div>

            <div>
              <p className="hp-label mb-2">Stat gains</p>
              <div className="grid grid-cols-4 gap-2">
                {STAT_KEYS.map((stat) => (
                  <StatChip
                    key={stat}
                    label={stat}
                    size="sm"
                    align="center"
                    value={
                      <>
                        +<CountUp value={statGains[stat] ?? 0} />
                      </>
                    }
                    valueClassName={
                      (statGains[stat] ?? 0) > 0 ? "text-[#F5C451]" : "text-[#8FA9CC]"
                    }
                  />
                ))}
              </div>
              <p className="hunter-mono mt-2 text-[11px] text-[#8FA9CC]">
                Level {summary.levelBefore} → {summary.levelAfter}
                {summary.rankBefore !== summary.rankAfter
                  ? ` · Rank ${summary.rankBefore} → ${summary.rankAfter}`
                  : ""}
              </p>
            </div>
          </div>

          {summary.prs.length > 0 ? (
            <div className="mt-4">
              <p className="hp-label mb-2">Personal records</p>
              <ul className="space-y-1.5">
                {summary.prs.map((pr, index) => (
                  <li
                    key={`${pr.exercise}-${pr.metric}-${index}`}
                    className="hunter-mono flex flex-wrap items-center justify-between gap-2 border border-[#F5C451]/30 bg-[#F5C451]/6 px-2.5 py-2 text-[11px]"
                  >
                    <span className="text-[#DCEBFF]">{pr.exercise}</span>
                    <span className="text-[#F5C451]">
                      {METRIC_LABELS[pr.metric] ?? pr.metric}:{" "}
                      {formatMetricValue(pr.metric, pr.value)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {summary.questCleared ||
          summary.dungeonsCleared.length > 0 ||
          summary.achievements.length > 0 ? (
            <div className="mt-4 space-y-2">
              {summary.questCleared ? (
                <p className="hunter-mono flex items-center gap-2 border border-[#4ADE80]/35 bg-[#4ADE80]/8 px-3 py-2 text-[11px] text-[#4ADE80]">
                  <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                  Daily Quest cleared
                </p>
              ) : null}
              {summary.dungeonsCleared.map((name) => (
                <p
                  key={name}
                  className="hunter-mono border border-[#F5C451]/35 bg-[#F5C451]/6 px-3 py-2 text-[11px] text-[#F5C451]"
                >
                  Dungeon cleared: {name}
                </p>
              ))}
              {summary.achievements.map((achievement) => (
                <p
                  key={achievement.key}
                  className="hunter-mono border border-[#3FA9FF]/30 bg-[#3FA9FF]/8 px-3 py-2 text-[11px] text-[#DCEBFF]"
                >
                  Achievement unlocked: {achievement.name} — {achievement.description}
                </p>
              ))}
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleLogAnother} className="hp-btn hp-btn-gold">
              <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
              Log another workout
            </button>
            <Link href="/gym/records" className="hp-btn hp-btn-ghost">
              View records
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link href="/gym/quest" className="hp-btn hp-btn-ghost">
              Open quest
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        </SystemPanel>

        {levelUp?.open ? (
          levelUp.rankUp ? (
            <RankUpOverlay
              open={levelUp.open}
              rank={levelUp.rank}
              previousRank={levelUp.previousRank}
              level={levelUp.level}
              onClose={() =>
                setLevelUp((current) => (current ? { ...current, open: false } : null))
              }
            />
          ) : (
            <LevelUpOverlay
              open={levelUp.open}
              level={levelUp.level}
              rank={levelUp.rank}
              statGains={statGains}
              onClose={() =>
                setLevelUp((current) => (current ? { ...current, open: false } : null))
              }
            />
          )
        ) : null}
      </div>
    );
  }

  if (active) {
    const selectedIsCardio = isCardioGroup(selectedExercise?.muscleGroup);
    const selectedIsMobility = isMobilityGroup(selectedExercise?.muscleGroup);
    const timerLabel = formatElapsed(elapsedSeconds);

    const library = (
      <SystemPanel eyebrow="Exercise Library" title="Add exercise">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8FA9CC]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search exercises or muscle group…"
            aria-label="Search exercises"
            className="hp-input !pl-9"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            className="hp-chip"
            data-active={muscleFilter === "all"}
            onClick={() => setMuscleFilter("all")}
          >
            All
          </button>
          {muscleKeys.map((key) => (
            <button
              key={key}
              type="button"
              className="hp-chip"
              data-active={muscleFilter === key}
              onClick={() => setMuscleFilter(key)}
            >
              {muscleLabels[key] ?? key}
            </button>
          ))}
        </div>
        <div className="hp-scroll mt-3 grid max-h-[300px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
          {filteredExercises.map((exercise) => {
            const selected = exercise.id === selectedExerciseId;
            return (
              <button
                key={exercise.id}
                type="button"
                onClick={() => selectExercise(exercise.id)}
                className="flex min-h-11 items-center justify-between gap-2 border px-3 py-2 text-left transition-colors duration-200 ease-out"
                style={{
                  borderColor: selected ? "#3FA9FF" : "rgba(63,169,255,0.16)",
                  backgroundColor: selected ? "rgba(63,169,255,0.16)" : "rgba(5,7,15,0.45)",
                }}
              >
                <span className="min-w-0">
                  <span className="hunter-mono block truncate text-[12px] text-[#DCEBFF]">
                    {exercise.name}
                  </span>
                  <span className="hunter-mono block text-[11px] uppercase tracking-[0.14em] text-[#8FA9CC]">
                    {muscleLabels[exercise.muscleGroup] ?? exercise.muscleGroup}
                  </span>
                </span>
                <span className="hunter-mono shrink-0 border border-[#3FA9FF]/25 px-1.5 py-0.5 text-[11px] text-[#5CB8FF]">
                  {exercise.stat}
                </span>
              </button>
            );
          })}
          {filteredExercises.length === 0 ? (
            <p className="hunter-mono col-span-full py-4 text-center text-[11px] text-[#8FA9CC]">
              No exercises match &ldquo;{search}&rdquo;.
            </p>
          ) : null}
        </div>
      </SystemPanel>
    );

    return (
      <div className="space-y-4">
        <div className="grid gap-5 min-[1100px]:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] min-[1100px]:items-start">
          <div className="min-w-0 space-y-5 min-[1100px]:col-start-1 min-[1100px]:row-start-1">
            <SystemPanel
              eyebrow="Active Workout"
              title={`${active.workout.type} session`}
              tone="gold"
              headerRight={
                <span className="hunter-mono inline-flex items-center gap-1.5 text-[11px] tracking-[0.14em] text-[#F5C451] uppercase">
                  <span
                    className="hp-notif-pulse inline-block h-1.5 w-1.5 bg-[#F5C451] shadow-[0_0_8px_rgba(245,196,81,0.9)]"
                    aria-hidden="true"
                  />
                  Live
                </span>
              }
            >
              <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
                <div className="min-w-0">
                  <span className="hp-label block">Elapsed</span>
                  <span className="sys-timer block">
                    <span className="sr-only">Elapsed {timerLabel}</span>
                    <span aria-hidden="true">{timerLabel}</span>
                  </span>
                  <p className="hunter-mono mt-1.5 text-[11px] text-[#8FA9CC]">
                    {formatDate(active.workout.date)}
                    {active.workout.notes ? ` · ${active.workout.notes}` : ""}
                  </p>
                </div>
                <div className="grid w-full grid-cols-3 gap-2 sm:w-auto sm:min-w-[280px]">
                  {[
                    { label: "Sets", value: formatNumber(active.sets.length) },
                    {
                      label: "Volume",
                      value:
                        active.sets.length === 0
                          ? "0 kg"
                          : sessionVolume > 0
                            ? `${formatNumber(sessionVolume)} kg`
                            : "Bodyweight",
                    },
                    { label: "Exercises", value: formatNumber(exerciseCount) },
                  ].map((tile) => (
                    <StatChip key={tile.label} label={tile.label} value={tile.value} size="sm" />
                  ))}
                </div>
              </div>

              {suggested.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="hp-label">Template pick</span>
                  {suggested.map((name) => {
                    const match = exercises.find((exercise) => exercise.name === name);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => (match ? selectExercise(match.id) : undefined)}
                        disabled={!match}
                        className="hp-chip"
                        data-active={match?.id === selectedExerciseId}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              ) : null}

            </SystemPanel>

            {selectedExercise ? (
              <SystemPanel
                eyebrow="Set Logger"
                title="Current Exercise"
                headerRight={<StatusTag status="active" />}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="hunter-display text-[22px] leading-none font-bold text-[#DCEBFF] md:text-[26px]">
                      {selectedExercise.name}
                    </h3>
                    <p className="hunter-mono mt-1.5 text-[11px] tracking-[0.14em] text-[#8FA9CC] uppercase">
                      {muscleLabels[selectedExercise.muscleGroup] ?? selectedExercise.muscleGroup}
                    </p>
                  </div>
                  <span className="hunter-mono shrink-0 border border-[#3FA9FF]/40 bg-[#3FA9FF]/8 px-2 py-1 text-[11px] font-bold text-[#7CC7FF]">
                    {selectedExercise.stat}
                  </span>
                </div>
                {selectedSets.length > 0 ? (
                  <div className="sets-mini mb-4">
                    <div className="sets-mini-head">
                      <span>Sets</span>
                      <span>{selectedSets.length} logged</span>
                    </div>
                    <ul className="sets-mini-list">
                      {selectedSets.map((set) => (
                        <li key={set.id} className="sets-mini-row">
                          <span className="sets-mini-no">#{set.setNo}</span>
                          <span className="hunter-mono min-w-0 flex-1 truncate text-[12px] text-[#DCEBFF]">
                            {formatSetSummary(set)}
                          </span>
                          {prSetIds.includes(set.id) ? (
                            <span className="sets-mini-pr">PR</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {lastSetForSelected ? (
                  <p className="hunter-mono mb-3 text-[11px] text-[#8FA9CC]">
                    Prefilled from your last set ({formatSetSummary(lastSetForSelected)}). Adjust to
                    change.
                  </p>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  {selectedIsCardio ? (
                    <>
                      <div>
                        <label htmlFor="set-distance" className="hp-label mb-1.5 block">
                          Distance (km)
                        </label>
                        <input
                          id="set-distance"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          value={distanceInput}
                          onChange={(event) => setDistanceInput(event.target.value)}
                          disabled={pending}
                          placeholder="0"
                          className="hp-input"
                        />
                      </div>
                      <div>
                        <label htmlFor="set-minutes" className="hp-label mb-1.5 block">
                          Minutes
                        </label>
                        <input
                          id="set-minutes"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.1"
                          value={minutesInput}
                          onChange={(event) => setMinutesInput(event.target.value)}
                          disabled={pending}
                          placeholder="0"
                          className="hp-input"
                        />
                      </div>
                    </>
                  ) : selectedIsMobility ? (
                    <div>
                      <label htmlFor="set-minutes" className="hp-label mb-1.5 block">
                        Minutes
                      </label>
                      <input
                        id="set-minutes"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.1"
                        value={minutesInput}
                        onChange={(event) => setMinutesInput(event.target.value)}
                        disabled={pending}
                        placeholder="0"
                        className="hp-input"
                      />
                    </div>
                  ) : (
                    <>
                      <NumberStepper
                        id="set-reps"
                        label="Reps"
                        value={repsInput}
                        onChange={setRepsInput}
                        step={1}
                        min={1}
                        placeholder="10"
                        disabled={pending}
                      />
                      <NumberStepper
                        id="set-weight"
                        label="Weight (kg)"
                        hint="optional"
                        value={weightInput}
                        onChange={setWeightInput}
                        step={2.5}
                        min={0}
                        placeholder="Bodyweight"
                        disabled={pending}
                      />
                    </>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddSet}
                    disabled={pending}
                    className="hp-btn hp-btn-gold set-add-btn"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                    {pending ? "Adding…" : "Set"}
                  </button>
                  {lastSetForSelected ? (
                    <button
                      type="button"
                      onClick={() => handleRepeatSet(lastSetForSelected)}
                      disabled={pending}
                      className="hp-btn hp-btn-ghost"
                    >
                      + Set (copy last)
                    </button>
                  ) : null}
                </div>

                {setInputError ? (
                  <p role="alert" className="hunter-mono mt-3 text-[11px] text-[#FF8A95]">
                    {setInputError}
                  </p>
                ) : null}
              </SystemPanel>
            ) : null}

            {restEndsAt !== null ? (
              <RestTimerRing
                remaining={restRemaining ?? 0}
                duration={restDuration}
                onExtend={() =>
                  setRestEndsAt((current) => (current ? current + 15_000 : Date.now() + 15_000))
                }
                onSkip={() => setRestEndsAt(null)}
                onSelectDuration={(seconds) => {
                  setRestDuration(seconds);
                  setRestEndsAt(Date.now() + seconds * 1000);
                }}
              />
            ) : null}

            {active.sets.length > 0 ? (
              <SystemPanel
                eyebrow="Session"
                title="Logged sets"
                headerRight={
                  <span className="hunter-mono text-[11px] text-[#8FA9CC]">
                    {active.sets.length} total
                  </span>
                }
              >
                <div className="space-y-3">
                  {groupedSets.map((group) => (
                    <div key={group.key} className="border border-[#3FA9FF]/15 bg-[#05070F]/45">
                      <div className="flex items-center justify-between gap-2 border-b border-[#3FA9FF]/12 px-3 py-2">
                        <span className="hunter-display text-[14px] font-semibold text-[#DCEBFF]">
                          {group.exerciseName}
                        </span>
                        <span className="hunter-mono text-[11px] text-[#8FA9CC]">
                          {group.sets.length} set{group.sets.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <ul className="divide-y divide-[#3FA9FF]/10">
                        {group.sets.map((set) => (
                          <li
                            key={set.id}
                            className="set-row border-t border-[#3FA9FF]/10 first:border-t-0"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="hunter-mono flex h-8 w-8 shrink-0 items-center justify-center border border-[#3FA9FF]/20 bg-[#05070F]/70 text-[11px] text-[#8FA9CC]">
                                #{set.setNo}
                              </span>
                              <span className="min-w-0">
                                <span className="hunter-mono block truncate text-[13px] text-[#DCEBFF]">
                                  {formatSetSummary(set)}
                                </span>
                                {!isPlausibleSet(set) ? (
                                  <span className="hunter-mono block text-[11px] text-[#F5C451]">
                                    {IMPLAUSIBLE_SET_NOTE}
                                  </span>
                                ) : null}
                              </span>
                              {prSetIds.includes(set.id) ? (
                                <span className="hunter-mono shrink-0 border border-[#F5C451]/60 bg-[#F5C451]/12 px-1.5 py-0.5 text-[11px] font-bold text-[#F5C451] shadow-[0_0_8px_rgba(245,196,81,0.3)]">
                                  PR
                                </span>
                              ) : null}
                            </div>
                            <div className="set-row-actions">
                              <button
                                type="button"
                                onClick={() => handleRepeatSet(set)}
                                disabled={pending}
                                aria-label={`Add another set like set ${set.setNo} of ${set.exerciseName}`}
                                className="hp-btn hp-btn-ghost px-0"
                              >
                                <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveSet(set.id)}
                                disabled={pending}
                                aria-label={`Remove set ${set.setNo} of ${set.exerciseName}`}
                                className="hp-btn hp-btn-ghost px-0"
                              >
                                <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </SystemPanel>
            ) : null}
          </div>
          <div className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-start-1 min-[1100px]:sticky min-[1100px]:top-20">
            {library}
          </div>
        </div>

        <div className="active-finish-bar">
          {error ? (
            <p
              role="alert"
              className="hunter-mono min-w-0 flex-1 truncate text-[11px] text-[#FF8A95]"
            >
              {error}
            </p>
          ) : (
            <span className="hunter-mono hidden min-w-0 flex-1 text-[11px] tracking-[0.14em] text-[#8FA9CC] uppercase sm:block">
              {active.sets.length} set{active.sets.length === 1 ? "" : "s"} ·{" "}
              {active.sets.length > 0 && sessionVolume === 0
                ? "bodyweight"
                : `${formatNumber(sessionVolume)} kg`}
            </span>
          )}
          {discardConfirm ? (
            <>
              <span className="hunter-mono text-[11px] text-[#FF8A95]">Discard session?</span>
              <button
                type="button"
                onClick={handleDiscard}
                disabled={pending}
                className="hp-btn hp-btn-danger"
              >
                Yes, discard
              </button>
              <button
                type="button"
                onClick={() => setDiscardConfirm(false)}
                disabled={pending}
                className="hp-btn hp-btn-ghost"
              >
                Keep
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setDiscardConfirm(true)}
              disabled={pending}
              className="hp-btn hp-btn-ghost active-discard"
              aria-label="Discard workout"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Discard</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleFinish}
            disabled={pending}
            className="hp-btn hp-btn-gold active-finish-btn"
          >
            <Square className="h-3.5 w-3.5 fill-current" strokeWidth={2} aria-hidden="true" />
            {pending ? "Saving…" : "Finish"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 min-[1100px]:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] min-[1100px]:items-start">
      <SystemPanel
        eyebrow="Hunter System"
        title="Workout Logger"
        className="min-w-0 min-[1100px]:col-start-1 min-[1100px]:row-start-1"
      >
        <p className="hunter-mono text-[11.5px] text-[#8FA9CC]">
          Log sets. Earn XP. Break records.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-auto">
            <span className="hp-label mb-1.5 block">Session type</span>
            <div className="sys-segment" role="group" aria-label="Session type">
              {sessionTypeOptions.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setStartType(type)}
                  disabled={pending}
                  aria-pressed={startType === type}
                  data-active={startType === type}
                  className="sys-segment-btn"
                >
                  {type}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleStart(null)}
            disabled={pending}
            className="hp-btn hp-btn-gold w-full sm:w-auto"
          >
            <Play className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            {pending ? "Starting…" : "Start empty workout"}
          </button>
        </div>
        {error ? (
          <p role="alert" className="hunter-mono mt-3 text-[11px] text-[#FF8A95]">
            {error}
          </p>
        ) : null}
      </SystemPanel>

      <section className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-start-1">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="hunter-display text-[20px] leading-tight font-bold text-[#DCEBFF]">
              Templates
            </h2>
            <p className="hunter-mono mt-1 text-[11px] text-[#8FA9CC]">
              Start a routine with suggested exercises ready to pick.
            </p>
          </div>
          <Dumbbell
            className="hidden h-5 w-5 text-[#3FA9FF] sm:block"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </div>

        <ul className="mt-4 grid gap-2 sm:grid-cols-2 min-[1100px]:grid-cols-1">
          {templates.map((template) => {
            const visibleExercises = template.exercises.slice(0, 3);
            const extraCount = template.exercises.length - visibleExercises.length;
            return (
              <li
                key={template.key}
                className="flex min-w-0 items-center gap-2.5 border border-[#3FA9FF]/20 bg-[#05070F]/45 py-2 pr-2 pl-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <span className="hunter-mono shrink-0 text-[11px] tracking-[0.14em] text-[#7CC7FF] uppercase">
                      {template.type}
                    </span>
                    <span className="hunter-display truncate text-[14px] leading-tight font-semibold text-[#DCEBFF]">
                      {template.name}
                    </span>
                  </div>
                  <ul className="mt-1 flex min-w-0 flex-wrap items-center gap-1">
                    {visibleExercises.map((exercise) => (
                      <li
                        key={exercise}
                        className="hunter-mono border border-[#3FA9FF]/16 bg-[#05070F]/50 px-1.5 py-0.5 text-[11px] leading-tight text-[#8FA9CC]"
                      >
                        {exercise}
                      </li>
                    ))}
                    {extraCount > 0 ? (
                      <li
                        className="hunter-mono border border-[#3FA9FF]/25 px-1.5 py-0.5 text-[11px] leading-tight text-[#7CC7FF]"
                        aria-label={`${extraCount} more exercise${extraCount === 1 ? "" : "s"}`}
                      >
                        +{extraCount}
                      </li>
                    ) : null}
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => handleStart(template)}
                  disabled={pending}
                  aria-label={`Start ${template.name}`}
                  className="hp-btn hp-btn-gold hp-btn-sm shrink-0"
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  {pending ? "…" : "Start"}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <SystemPanel
        eyebrow="Activity Log"
        title="Recent Sessions"
        className="min-w-0 min-[1100px]:col-span-2"
        headerRight={
          <Link href="/gym/records" className="hp-btn hp-btn-ghost hp-btn-sm">
            View all
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </Link>
        }
      >
        {recent.length === 0 ? (
          <p className="hunter-mono text-[12px] text-[#8FA9CC]">
            No sessions logged yet. Start a workout above and finish it to see it here.
          </p>
        ) : (
          <ul className="divide-y divide-[#3FA9FF]/12">
            {recent.map((workout) => (
              <li
                key={workout.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Dumbbell
                    className="h-4 w-4 shrink-0 text-[#3FA9FF]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="hunter-display truncate text-[14px] font-semibold text-[#DCEBFF]">
                      {workout.type} · {formatDate(workout.date)}
                    </p>
                    <p className="hunter-mono text-[11px] text-[#8FA9CC]">
                      {workout.durationMin ?? 0} min · {workout.setCount} set
                      {workout.setCount === 1 ? "" : "s"} ·{" "}
                      {workout.volumeKg > 0 ? `${formatNumber(workout.volumeKg)} kg` : "bodyweight"}
                    </p>
                    {stravaMarks[workout.id]?.imported ? (
                      <span className="mt-1 block">
                        <FromStravaBadge duplicate={stravaMarks[workout.id]?.duplicate} />
                      </span>
                    ) : null}
                  </div>
                </div>
                <span className="hunter-mono shrink-0 text-[11px] font-bold text-[#F5C451]">
                  +{workout.xpAwarded} XP
                </span>
              </li>
            ))}
          </ul>
        )}
      </SystemPanel>
    </div>
  );
}
