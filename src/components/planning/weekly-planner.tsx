"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { scheduleTaskAction } from "@/app/(lifeos)/tasks/actions";

export function ScheduleTaskButton({
  taskId,
  dueDate,
  label = "Add to week",
}: {
  taskId: string;
  dueDate: string;
  label?: string;
}) {
  const [scheduled, setScheduled] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  if (scheduled) {
    return <span className="text-[12px] font-medium text-success">Planned</span>;
  }

  const schedule = () => {
    setError(null);
    startTransition(async () => {
      const result = await scheduleTaskAction(taskId, dueDate);
      if (result?.error) {
        setError(result.error);
        return;
      }
      setScheduled(true);
    });
  };

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" variant="outline" size="sm" onClick={schedule} disabled={pending}>
        {pending ? "Adding…" : label}
      </Button>
      {error ? (
        <span role="alert" className="text-[12px] text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}
