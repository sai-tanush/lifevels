"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { saveTaskAction } from "@/app/(lifeos)/tasks/actions";
import { RecurrenceField } from "./task-controls";
import { OPEN_NEW_TASK_EVENT } from "@/components/lifeos/shortcuts";
import { TASK_PRIORITY_OPTIONS } from "./task-utils";

export type TaskFormGoal = { id: string; title: string };
export type TaskFormArea = { id: string; name: string };

function TaskCreateForm({
  goals,
  areas,
  defaultDueDate,
  defaultGoalId,
  defaultAreaId,
  onDone,
  onCancel,
}: {
  goals: TaskFormGoal[];
  areas: TaskFormArea[];
  defaultDueDate: string | null;
  defaultGoalId: string | null;
  defaultAreaId: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = React.useActionState(saveTaskAction, undefined);
  const [recurrence, setRecurrence] = React.useState("");
  const savedRef = React.useRef(false);

  React.useEffect(() => {
    if (state?.success && !savedRef.current) {
      savedRef.current = true;
      onDone();
    }
  }, [state, onDone]);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="status" value="todo" />
      <input type="hidden" name="recurrenceRule" value={recurrence} />

      <div className="space-y-1.5">
        <Label htmlFor="new-task-title">Title</Label>
        <Input
          id="new-task-title"
          name="title"
          placeholder="e.g. Send invoice"
          required
          maxLength={200}
          disabled={pending}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="new-task-due">Due date</Label>
          <Input
            id="new-task-due"
            name="dueDate"
            type="date"
            defaultValue={defaultDueDate ?? ""}
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-task-priority">Priority</Label>
          <NativeSelect
            id="new-task-priority"
            name="priority"
            defaultValue="medium"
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
          <Label htmlFor="new-task-goal">Goal</Label>
          <NativeSelect
            id="new-task-goal"
            name="goalId"
            defaultValue={defaultGoalId ?? ""}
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
          <Label htmlFor="new-task-area">Area</Label>
          <NativeSelect
            id="new-task-area"
            name="areaId"
            defaultValue={defaultAreaId ?? ""}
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

      <RecurrenceField initialRule={null} onChange={setRecurrence} />

      <div className="space-y-1.5">
        <Label htmlFor="new-task-desc">Notes</Label>
        <Textarea
          id="new-task-desc"
          name="description"
          rows={2}
          maxLength={2000}
          placeholder="Optional details."
          disabled={pending}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Add task"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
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

export function NewTaskPanel({
  goals,
  areas,
  defaultDueDate = null,
  defaultGoalId = null,
  defaultAreaId = null,
  triggerLabel = "New task",
}: {
  goals: TaskFormGoal[];
  areas: TaskFormArea[];
  defaultDueDate?: string | null;
  defaultGoalId?: string | null;
  defaultAreaId?: string | null;
  triggerLabel?: string;
}) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const openSheet = () => setOpen(true);
    window.addEventListener(OPEN_NEW_TASK_EVENT, openSheet);
    return () => window.removeEventListener(OPEN_NEW_TASK_EVENT, openSheet);
  }, []);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button type="button" variant="outline" size="sm">
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {triggerLabel}
        </Button>
      }
      title={triggerLabel}
      description="Due date, priority, goal, area and repeat."
    >
      <TaskCreateForm
        goals={goals}
        areas={areas}
        defaultDueDate={defaultDueDate}
        defaultGoalId={defaultGoalId}
        defaultAreaId={defaultAreaId}
        onDone={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </ResponsiveSheet>
  );
}
