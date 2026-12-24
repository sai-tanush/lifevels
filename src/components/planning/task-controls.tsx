"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  MoreHorizontal,
  Plus,
  Repeat,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, parseISODate, relativeDayLabel, todayISO } from "@/lib/dates";
import { areaColorVar } from "@/lib/area-colors";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/lifeos/toast";
import type { TaskPriority, TaskStatus } from "@/server/db/schema";
import {
  deleteTaskAction,
  quickAddTaskAction,
  restoreTaskAction,
  saveTaskAction,
  scheduleTaskAction,
  setTaskStatusAction,
  toggleTaskAction,
} from "@/app/(lifeos)/tasks/actions";
import {
  TASK_PRIORITY_LABELS,
  TASK_PRIORITY_OPTIONS,
  WEEKDAY_LABELS,
  formatRecurrence,
  parseRecurrence,
  recurrenceFormState,
  serializeRecurrence,
} from "./task-utils";

export type TaskItem = {
  id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  dueDate: string | null;
  status: TaskStatus;
  goalId: string | null;
  areaId: string | null;
  recurrenceRule: string | null;
};

export type GoalOption = { id: string; title: string };
export type AreaOption = { id: string; name: string; color: string };

const PRIORITY_RING: Record<TaskPriority, string> = {
  urgent: "border-danger",
  high: "border-warning",
  medium: "border-accent",
  low: "border-text-muted/60",
};

export function useTaskDoneToggle(taskId: string, serverDone: boolean) {
  const toast = useToast();
  const [optimisticDone, setOptimisticDone] = React.useOptimistic(
    serverDone,
    (_current, next: boolean) => next,
  );
  const [pending, startTransition] = React.useTransition();

  const toggle = React.useCallback(
    (next: boolean) => {
      if (pending) return;
      startTransition(async () => {
        setOptimisticDone(next);
        const result = await toggleTaskAction(taskId, next);
        if (result?.error) {
          toast.error(result.error);
        }
      });
    },
    [pending, setOptimisticDone, taskId, toast],
  );

  return { done: optimisticDone, toggle, pending };
}

export function TaskCheckboxButton({
  checked,
  title,
  priority = "medium",
  onToggle,
  className,
}: {
  checked: boolean;
  title: string;
  priority?: TaskPriority;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={checked ? `Reopen ${title}` : `Complete ${title}`}
      onClick={onToggle}
      className={cn(
        "relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-bg transition-colors duration-150 ease-out after:absolute after:-inset-3 after:content-['']",
        checked
          ? "border-accent bg-accent-solid text-on-accent"
          : cn(PRIORITY_RING[priority], "hover:bg-bg-subtle"),
        className,
      )}
    >
      {checked ? <Check className="check-pop h-3 w-3" strokeWidth={3} aria-hidden="true" /> : null}
    </button>
  );
}

export function TaskCheckbox({
  taskId,
  done,
  title,
  priority = "medium",
  className,
}: {
  taskId: string;
  done: boolean;
  title: string;
  priority?: TaskPriority;
  className?: string;
}) {
  const { done: checked, toggle } = useTaskDoneToggle(taskId, done);

  return (
    <TaskCheckboxButton
      checked={checked}
      title={title}
      priority={priority}
      onToggle={() => toggle(!checked)}
      className={className}
    />
  );
}

const TaskOptimisticContext = React.createContext<((task: TaskItem) => void) | null>(null);

export type QuickAddTaskConfig = {
  today?: string;
  defaultDueDate?: string | null;
  defaultGoalId?: string | null;
  defaultAreaId?: string | null;
  placeholder?: string;
  showDueHint?: boolean;
};

function parseNaturalDate(input: string, today: string): { title: string; dueDate: string | null } {
  const match =
    /\b(today|tomorrow|next\s+week|(?:next\s+)?(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))\s*$/i.exec(
      input,
    );
  if (!match) return { title: input.trim(), dueDate: null };

  const token = match[1].toLowerCase().replace(/\s+/g, " ");
  let dueDate: string;
  if (token === "today") {
    dueDate = today;
  } else if (token === "tomorrow") {
    dueDate = addDays(today, 1);
  } else if (token === "next week") {
    dueDate = addDays(today, 7);
  } else {
    const isNext = token.startsWith("next ");
    const name = token.replace("next ", "").slice(0, 3);
    const names = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    const target = names.indexOf(name);
    const current = (parseISODate(today).getUTCDay() + 6) % 7;
    let delta = (target - current + 7) % 7;
    if (delta === 0) delta = 7;
    if (isNext) delta += 7;
    dueDate = addDays(today, delta);
  }

  return { title: input.slice(0, match.index).trim(), dueDate };
}

export function QuickAddTask({
  today = todayISO(),
  defaultDueDate = null,
  defaultGoalId = null,
  defaultAreaId = null,
  placeholder = "Add a task…",
  showDueHint = true,
}: QuickAddTaskConfig) {
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const addOptimisticTask = React.useContext(TaskOptimisticContext);
  const toast = useToast();

  const parsed = parseNaturalDate(value, today);
  const hint = parsed.dueDate ?? defaultDueDate;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const title = parsed.title.trim();
    if (!title || pending) return;
    const dueDate = parsed.dueDate ?? defaultDueDate;
    const previousValue = value;
    setValue("");
    setError(null);
    startTransition(async () => {
      addOptimisticTask?.({
        id: `optimistic-task-${Date.now()}`,
        title,
        description: null,
        priority: "medium",
        dueDate,
        status: "todo",
        goalId: defaultGoalId,
        areaId: defaultAreaId,
        recurrenceRule: null,
      });
      const result = await quickAddTaskAction({
        title,
        dueDate,
        goalId: defaultGoalId,
        areaId: defaultAreaId,
      });
      if ("error" in result) {
        setValue(previousValue);
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  return (
    <form onSubmit={submit} className="w-full">
      <div className="relative flex items-center">
        <Plus
          className="pointer-events-none absolute left-3 h-4 w-4 text-text-muted"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={placeholder}
          aria-label="Quick add task"
          className="pl-9 pr-24"
          disabled={pending}
        />
        {showDueHint && hint ? (
          <span className="pointer-events-none absolute right-3 text-[11px] tabular-nums text-text-muted">
            {relativeDayLabel(hint, today)}
          </span>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function TaskCollection({
  tasks,
  goals,
  areas,
  quickAdd,
  quickAddClassName,
  emptyState,
  showGoal = true,
  className = "space-y-4",
}: {
  tasks: TaskItem[];
  goals: GoalOption[];
  areas: AreaOption[];
  quickAdd?: QuickAddTaskConfig;
  quickAddClassName?: string;
  emptyState?: React.ReactNode;
  showGoal?: boolean;
  className?: string;
}) {
  const [optimisticTasks, addOptimisticTask] = React.useOptimistic<TaskItem[], TaskItem>(
    [],
    (current, task) => [task, ...current],
  );
  const combined = React.useMemo(() => [...optimisticTasks, ...tasks], [optimisticTasks, tasks]);

  return (
    <TaskOptimisticContext.Provider value={addOptimisticTask}>
      <div className={className}>
        {quickAdd ? (
          <div className={quickAddClassName}>
            <QuickAddTask {...quickAdd} />
          </div>
        ) : null}
        {combined.length === 0 ? (
          (emptyState ?? null)
        ) : (
          <TaskList tasks={combined} goals={goals} areas={areas} showGoal={showGoal} />
        )}
      </div>
    </TaskOptimisticContext.Provider>
  );
}

export function RecurrenceField({
  initialRule,
  onChange,
}: {
  initialRule: string | null;
  onChange: (rule: string) => void;
}) {
  const initial = recurrenceFormState(initialRule);
  const [kind, setKind] = React.useState(initial.kind);
  const [days, setDays] = React.useState<number[]>(initial.days);

  React.useEffect(() => {
    if (kind === "none") onChange("");
    else if (kind === "weekly")
      onChange(
        days.length > 0
          ? serializeRecurrence({ type: "weekly", days: [...days].sort((a, b) => a - b) })
          : "",
      );
    else onChange(kind);
  }, [kind, days, onChange]);

  const toggleDay = (day: number) => {
    setDays((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day],
    );
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="task-recurrence">Repeat</Label>
      <NativeSelect
        id="task-recurrence"
        value={kind}
        onChange={(event) => setKind(event.target.value as typeof kind)}
      >
        <option value="none">Does not repeat</option>
        <option value="daily">Every day</option>
        <option value="weekdays">Weekdays</option>
        <option value="weekly">Every week</option>
        <option value="monthly">Every month</option>
      </NativeSelect>
      {kind === "weekly" ? (
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAY_LABELS.map((label, index) => {
            const day = index + 1;
            const active = days.includes(day);
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={() => toggleDay(day)}
                className={cn(
                  "h-11 min-w-11 rounded-md px-2 text-[12px] transition-colors duration-150 ease-out lg:h-8 lg:min-w-10",
                  active
                    ? "bg-accent-solid text-on-accent"
                    : "bg-bg-muted text-text-muted hover:text-text",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function TaskEditForm({
  task,
  goals,
  areas,
  onClose,
}: {
  task: TaskItem;
  goals: GoalOption[];
  areas: AreaOption[];
  onClose: () => void;
}) {
  const [state, formAction, pending] = React.useActionState(saveTaskAction, undefined);
  const [recurrence, setRecurrence] = React.useState(task.recurrenceRule ?? "");

  React.useEffect(() => {
    if (state?.success) onClose();
  }, [state, onClose]);

  return (
    <form action={formAction} className="mt-3 space-y-3 rounded-md bg-bg-subtle p-3">
      <input type="hidden" name="id" value={task.id} />
      <input type="hidden" name="status" value={task.status} />
      <input type="hidden" name="recurrenceRule" value={recurrence} />
      <div className="space-y-1.5">
        <Label htmlFor={`task-title-${task.id}`}>Title</Label>
        <Input
          id={`task-title-${task.id}`}
          name="title"
          defaultValue={task.title}
          required
          maxLength={200}
          disabled={pending}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`task-due-${task.id}`}>Due date</Label>
          <Input
            id={`task-due-${task.id}`}
            name="dueDate"
            type="date"
            defaultValue={task.dueDate ?? ""}
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`task-priority-${task.id}`}>Priority</Label>
          <NativeSelect
            id={`task-priority-${task.id}`}
            name="priority"
            defaultValue={task.priority}
            disabled={pending}
          >
            {TASK_PRIORITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`task-goal-${task.id}`}>Goal</Label>
          <NativeSelect
            id={`task-goal-${task.id}`}
            name="goalId"
            defaultValue={task.goalId ?? ""}
            disabled={pending}
          >
            <option value="">No goal</option>
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`task-area-${task.id}`}>Area</Label>
          <NativeSelect
            id={`task-area-${task.id}`}
            name="areaId"
            defaultValue={task.areaId ?? ""}
            disabled={pending}
          >
            <option value="">No area</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <RecurrenceField initialRule={task.recurrenceRule} onChange={setRecurrence} />
      <div className="space-y-1.5">
        <Label htmlFor={`task-desc-${task.id}`}>Notes</Label>
        <Textarea
          id={`task-desc-${task.id}`}
          name="description"
          defaultValue={task.description ?? ""}
          rows={2}
          maxLength={2000}
          disabled={pending}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save task"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        {state?.error ? (
          <span role="alert" className="text-[12px] text-danger">
            {state.error}
          </span>
        ) : null}
      </div>
    </form>
  );
}

const SWIPE_REVEAL_WIDTH = 152;
const SWIPE_COMPLETE_THRESHOLD = 56;
const SWIPE_REVEAL_THRESHOLD = -64;

export function TaskRow({
  task,
  goals,
  areas,
  showGoal = true,
}: {
  task: TaskItem;
  goals: GoalOption[];
  areas: AreaOption[];
  showGoal?: boolean;
}) {
  const [editing, setEditing] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const router = useRouter();
  const [removed, setRemoved] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const serverDone = task.status === "done";
  const { done, toggle: toggleDone } = useTaskDoneToggle(task.id, serverDone);
  const toast = useToast();
  const [dueDate, setDueDate] = React.useState(task.dueDate);
  const [rescheduling, setRescheduling] = React.useState(false);
  const [rescheduleDate, setRescheduleDate] = React.useState(
    task.dueDate ?? addDays(todayISO(), 1),
  );
  const [rescheduleError, setRescheduleError] = React.useState<string | null>(null);
  const [scheduling, setScheduling] = React.useState(false);
  const [revealed, setRevealed] = React.useState(false);
  const [offset, setOffset] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const offsetRef = React.useRef(0);
  const suppressClickRef = React.useRef(false);
  const gestureRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseOffset: number;
    active: boolean;
    lock: "none" | "h" | "v";
  } | null>(null);

  React.useEffect(() => {
    setDueDate(task.dueDate);
    setRescheduleDate(task.dueDate ?? addDays(todayISO(), 1));
  }, [task.dueDate]);

  const goal = goals.find((option) => option.id === task.goalId);
  const area = areas.find((option) => option.id === task.areaId);
  const overdue = Boolean(dueDate && !done && dueDate < todayISO());
  const recurrence = parseRecurrence(task.recurrenceRule);

  if (removed) return null;

  const applyOffset = (next: number) => {
    offsetRef.current = next;
    setOffset(next);
  };

  const closeReveal = () => {
    setRevealed(false);
    applyOffset(0);
  };

  const openReveal = () => {
    setRevealed(true);
    applyOffset(-SWIPE_REVEAL_WIDTH);
  };

  const completeTask = () => {
    if (done) return;
    toggleDone(true);
  };

  const remove = () => {
    setRemoving(true);
    closeReveal();
    startTransition(async () => {
      const result = await deleteTaskAction(task.id);
      if (result?.error) {
        setRemoving(false);
        toast.error(result.error);
        return;
      }
      const snapshot = result.data?.task;
      window.setTimeout(() => setRemoved(true), 200);
      if (snapshot) {
        toast.undo("Task deleted.", () => {
          startTransition(async () => {
            const restored = await restoreTaskAction(snapshot);
            if (restored?.error) {
              toast.error(restored.error);
              return;
            }
            setRemoved(false);
            router.refresh();
          });
        });
      }
    });
  };

  const submitReschedule = (event: React.FormEvent) => {
    event.preventDefault();
    if (!rescheduleDate || scheduling) return;
    setScheduling(true);
    setRescheduleError(null);
    startTransition(async () => {
      const result = await scheduleTaskAction(task.id, rescheduleDate);
      setScheduling(false);
      if (result?.error) {
        setRescheduleError(result.error);
        toast.error(result.error);
        return;
      }
      setDueDate(rescheduleDate);
      setRescheduling(false);
    });
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" || removing) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("[data-no-swipe]")) return;
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseOffset: revealed ? -SWIPE_REVEAL_WIDTH : 0,
      active: false,
      lock: "none",
    };
    suppressClickRef.current = false;
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (gesture.lock === "none") {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        gestureRef.current = null;
        return;
      }
      gesture.lock = "h";
      gesture.active = true;
      suppressClickRef.current = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // pointer capture can fail if the pointer was released
      }
      setDragging(true);
    }
    if (!gesture.active) return;
    event.preventDefault();
    let next = gesture.baseOffset + dx;
    if (next > 0) next = Math.min(next, 96);
    if (next < -SWIPE_REVEAL_WIDTH) next = -SWIPE_REVEAL_WIDTH;
    applyOffset(next);
  };

  const finishPointer = (event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    if (!gesture.active) {
      if (revealed) closeReveal();
      return;
    }
    setDragging(false);
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // ignore capture release errors
    }
    if (cancelled) {
      if (revealed) openReveal();
      else applyOffset(0);
      return;
    }
    const finalOffset = offsetRef.current;
    if (finalOffset > SWIPE_COMPLETE_THRESHOLD) {
      closeReveal();
      completeTask();
    } else if (finalOffset < SWIPE_REVEAL_THRESHOLD) {
      openReveal();
    } else {
      closeReveal();
    }
  };

  return (
    <li
      className={cn(
        "group motion-row motion-row-enter grid grid-rows-[1fr] border-b border-border last:border-b-0",
        (removing || removed) && "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="relative">
          <div
            className={cn(
              "absolute inset-y-0 left-0 flex items-center gap-1.5 pl-3 text-[11px] font-medium text-success transition-opacity duration-150 ease-out md:hidden",
              offset > 0 && !done ? "opacity-100" : "opacity-0",
            )}
            aria-hidden="true"
          >
            <Check className="h-4 w-4" strokeWidth={2} />
            Done
          </div>
          <div
            className={cn(
              "absolute inset-y-0 right-0 z-20 flex w-[152px] items-stretch md:hidden",
              revealed || offset < 0 ? "visible" : "invisible",
              dragging ? "transition-none" : "transition-transform duration-200 ease-out",
            )}
            style={{
              transform: `translateX(${Math.min(100, Math.max(0, 100 + (offset / SWIPE_REVEAL_WIDTH) * 100))}%)`,
            }}
            aria-hidden={!revealed}
          >
            <button
              type="button"
              onClick={() => {
                closeReveal();
                setRescheduling(true);
              }}
              tabIndex={revealed ? 0 : -1}
              className="flex flex-1 flex-col items-center justify-center gap-0.5 bg-bg-muted text-[11px] font-medium text-text active:brightness-95"
            >
              <CalendarDays className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Reschedule
            </button>
            <button
              type="button"
              onClick={() => {
                closeReveal();
                setConfirming(true);
              }}
              tabIndex={revealed ? 0 : -1}
              className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-danger active:brightness-95"
              style={{ backgroundColor: "color-mix(in srgb, var(--danger) 10%, var(--bg))" }}
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Delete
            </button>
          </div>

          <div
            className={cn(
              "relative z-10 touch-pan-y bg-bg py-2.5",
              dragging ? "transition-none" : "transition-transform duration-200 ease-out",
            )}
            style={{ transform: `translateX(${Math.max(0, offset)}px)` }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(event) => finishPointer(event, false)}
            onPointerCancel={(event) => finishPointer(event, true)}
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5" data-no-swipe>
                <TaskCheckboxButton
                  checked={done}
                  priority={task.priority}
                  title={task.title}
                  onToggle={() => toggleDone(!done)}
                />
              </span>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    if (revealed) {
                      closeReveal();
                      return;
                    }
                    setEditing((value) => !value);
                  }}
                  aria-expanded={editing}
                  className={cn(
                    "line-clamp-2 min-h-11 w-full break-words text-left text-[14px] leading-snug transition-colors duration-150 ease-out hover:text-accent-text lg:min-h-0",
                    done ? "text-text-muted line-through" : "text-text",
                  )}
                >
                  {task.title}
                </button>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-text-muted">
                  <span
                    className={cn(
                      !done && task.priority === "urgent" && "text-danger",
                      !done && task.priority === "high" && "text-warning",
                    )}
                  >
                    {TASK_PRIORITY_LABELS[task.priority]}
                  </span>
                  {dueDate ? (
                    <span className={cn(overdue && "text-danger")}>
                      {relativeDayLabel(dueDate)}
                    </span>
                  ) : null}
                  {showGoal && goal ? (
                    <span className="max-w-[180px] truncate">{goal.title}</span>
                  ) : null}
                  {area ? (
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: areaColorVar(area.color) }}
                        aria-hidden="true"
                      />
                      {area.name}
                    </span>
                  ) : null}
                  {recurrence ? (
                    <span className="inline-flex items-center gap-1">
                      <Repeat className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      {formatRecurrence(recurrence)}
                    </span>
                  ) : null}
                </div>
                {rescheduling ? (
                  <form
                    onSubmit={submitReschedule}
                    data-no-swipe
                    className="mt-2 flex flex-wrap items-center gap-2"
                  >
                    <Input
                      type="date"
                      value={rescheduleDate}
                      onChange={(event) => setRescheduleDate(event.target.value)}
                      aria-label={`New due date for ${task.title}`}
                      className="h-11 w-[132px] text-[12px] tabular-nums lg:h-9"
                      disabled={scheduling}
                    />
                    <Button type="submit" size="sm" disabled={scheduling} className="px-2.5">
                      {scheduling ? "Moving…" : "Move"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setRescheduling(false);
                        setRescheduleError(null);
                      }}
                      disabled={scheduling}
                      className="px-2.5"
                    >
                      Cancel
                    </Button>
                    {rescheduleError ? (
                      <span role="alert" className="text-[12px] text-danger">
                        {rescheduleError}
                      </span>
                    ) : null}
                  </form>
                ) : null}
                {editing ? (
                  <TaskEditForm
                    task={task}
                    goals={goals}
                    areas={areas}
                    onClose={() => setEditing(false)}
                  />
                ) : null}
              </div>
              {confirming ? (
                <div className="flex shrink-0 items-center gap-2 text-[12px]" data-no-swipe>
                  <button
                    type="button"
                    onClick={remove}
                    className="font-medium text-danger hover:underline"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="text-text-muted hover:text-text"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div data-no-swipe>
                  <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    aria-label={`Delete ${task.title}`}
                    className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger md:flex md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 lg:h-8 lg:w-8"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  <div className="relative shrink-0 md:hidden">
                    <button
                      type="button"
                      onClick={() => setMenuOpen((value) => !value)}
                      aria-label={`Task actions for ${task.title}`}
                      aria-expanded={menuOpen}
                      className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text"
                    >
                      <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    {menuOpen ? (
                      <div className="menu-surface absolute right-0 top-full z-20 mt-1 w-40 rounded-md border border-border bg-bg p-1 shadow-[var(--shadow-popover)]">
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            setRescheduling(true);
                          }}
                          className="flex min-h-11 w-full items-center gap-2 rounded-[4px] px-2 py-2 text-left text-[13px] text-text transition-colors duration-150 ease-out hover:bg-bg-subtle"
                        >
                          <CalendarDays className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            setConfirming(true);
                          }}
                          className="flex min-h-11 w-full items-center gap-2 rounded-[4px] px-2 py-2 text-left text-[13px] text-danger transition-colors duration-150 ease-out hover:bg-bg-subtle"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

export function TaskList({
  tasks,
  goals,
  areas,
  showGoal = true,
}: {
  tasks: TaskItem[];
  goals: GoalOption[];
  areas: AreaOption[];
  showGoal?: boolean;
}) {
  const [showCompleted, setShowCompleted] = React.useState(false);
  const active = tasks.filter((task) => task.status !== "done");
  const completed = tasks.filter((task) => task.status === "done");

  return (
    <div>
      {active.length > 0 ? (
        <ul>
          {active.map((task) => (
            <TaskRow key={task.id} task={task} goals={goals} areas={areas} showGoal={showGoal} />
          ))}
        </ul>
      ) : null}
      {completed.length > 0 ? (
        <div className={cn(active.length > 0 && "mt-1 border-t border-border pt-1")}>
          <button
            type="button"
            aria-expanded={showCompleted}
            onClick={() => setShowCompleted((value) => !value)}
            className="inline-flex h-11 items-center gap-1.5 rounded-md px-1 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text lg:h-8"
          >
            <ChevronRight
              className={cn(
                "h-4 w-4 transition-transform duration-150 ease-out",
                showCompleted && "rotate-90",
              )}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Completed ({completed.length})
          </button>
          {showCompleted ? (
            <ul>
              {completed.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  goals={goals}
                  areas={areas}
                  showGoal={showGoal}
                />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const BOARD_STATUSES: Array<{ value: TaskStatus; label: string }> = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "Doing" },
  { value: "done", label: "Done" },
];

export function TaskStatusControls({ task }: { task: TaskItem }) {
  const toast = useToast();
  const [status, setOptimisticStatus] = React.useOptimistic(
    task.status,
    (_current, next: TaskStatus) => next,
  );
  const [pending, startTransition] = React.useTransition();

  const index = BOARD_STATUSES.findIndex((entry) => entry.value === status);

  const move = (direction: -1 | 1) => {
    const next = BOARD_STATUSES[index + direction];
    if (!next || pending) return;
    startTransition(async () => {
      setOptimisticStatus(next.value);
      const result = await setTaskStatusAction(task.id, next.value);
      if (result?.error) toast.error(result.error);
    });
  };

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => move(-1)}
        disabled={index <= 0}
        aria-label="Move to previous column"
        className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text disabled:opacity-30 lg:h-8 lg:w-8"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => move(1)}
        disabled={index >= BOARD_STATUSES.length - 1}
        aria-label="Move to next column"
        className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text disabled:opacity-30 lg:h-8 lg:w-8"
      >
        <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
