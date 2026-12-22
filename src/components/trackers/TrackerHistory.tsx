"use client";

import * as React from "react";
import { formatDate } from "@/lib/dates";
import type { TrackerLogMeta } from "@/server/db/schema";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ShowMore } from "@/components/lifeos/show-more";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteTrackerLogAction, updateTrackerLogAction } from "./actions";
import { formatValue } from "./format";
import { useTrackerActivity } from "./TrackerActivityProvider";

export type HistoryLog = {
  id: string;
  date: string;
  value: number;
  note: string | null;
  meta: TrackerLogMeta | null;
};

function LogEditForm({
  log,
  tracker,
  badminton,
  onDone,
}: {
  log: HistoryLog;
  tracker: { id: string; kind: string; unit: string };
  badminton: boolean;
  onDone: () => void;
}) {
  const [state, formAction, pending] = React.useActionState(updateTrackerLogAction, undefined);

  React.useEffect(() => {
    if (state?.success) onDone();
  }, [state, onDone]);

  const isBool = tracker.kind === "bool";
  const meta = log.meta ?? {};

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={log.id} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor={`edit-date-${log.id}`}>Date</Label>
          <Input
            id={`edit-date-${log.id}`}
            name="date"
            type="date"
            defaultValue={log.date}
            required
            disabled={pending}
          />
        </div>
        {!isBool ? (
          <div className="space-y-1.5">
            <Label htmlFor={`edit-value-${log.id}`}>
              {badminton ? "Duration (min)" : `Value${tracker.unit ? ` (${tracker.unit})` : ""}`}
            </Label>
            <Input
              id={`edit-value-${log.id}`}
              name="value"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              required
              defaultValue={log.value}
              disabled={pending}
              className="tabular-nums"
            />
          </div>
        ) : null}
        {badminton ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`edit-played-${log.id}`}>Matches played</Label>
              <Input
                id={`edit-played-${log.id}`}
                name="matchesPlayed"
                type="number"
                inputMode="numeric"
                min="0"
                max="99"
                step="1"
                defaultValue={meta.matchesPlayed ?? ""}
                disabled={pending}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`edit-won-${log.id}`}>Matches won</Label>
              <Input
                id={`edit-won-${log.id}`}
                name="matchesWon"
                type="number"
                inputMode="numeric"
                min="0"
                max="99"
                step="1"
                defaultValue={meta.matchesWon ?? ""}
                disabled={pending}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`edit-intensity-${log.id}`}>Intensity</Label>
              <NativeSelect
                id={`edit-intensity-${log.id}`}
                name="intensity"
                defaultValue={meta.intensity != null ? String(meta.intensity) : ""}
                disabled={pending}
              >
                <option value="">Not set</option>
                <option value="1">1 · Light</option>
                <option value="2">2 · Easy</option>
                <option value="3">3 · Moderate</option>
                <option value="4">4 · Hard</option>
                <option value="5">5 · All out</option>
              </NativeSelect>
            </div>
          </>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`edit-note-${log.id}`}>Note</Label>
        <Textarea
          id={`edit-note-${log.id}`}
          name="note"
          defaultValue={log.note ?? ""}
          maxLength={500}
          disabled={pending}
          className="min-h-[60px]"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        {state?.error ? (
          <p role="alert" className="text-[12px] text-danger">
            {state.error}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function LogRow({
  log,
  tracker,
  badminton,
}: {
  log: HistoryLog;
  tracker: { id: string; kind: string; unit: string };
  badminton: boolean;
}) {
  const [editing, setEditing] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const isBool = tracker.kind === "bool";
  const meta = log.meta ?? {};

  const onDone = React.useCallback(() => setEditing(false), []);

  return (
    <li className="py-3 first:pt-2">
      {editing ? (
        <LogEditForm log={log} tracker={tracker} badminton={badminton} onDone={onDone} />
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="text-[13px] font-medium tabular-nums text-text">
                {formatDate(log.date)}
              </span>
              <span className="text-[13px] tabular-nums text-text">
                {isBool
                  ? "Done"
                  : `${formatValue(log.value)}${tracker.unit ? ` ${tracker.unit}` : ""}`}
              </span>
              {badminton && (meta.matchesPlayed != null || meta.intensity != null) ? (
                <span className="flex flex-wrap items-center gap-x-2 text-[12px] text-text-muted tabular-nums">
                  {meta.matchesPlayed != null ? (
                    <span>
                      Matches {meta.matchesWon ?? 0}/{meta.matchesPlayed}
                    </span>
                  ) : null}
                  {meta.intensity != null ? <span>Intensity {meta.intensity}/5</span> : null}
                </span>
              ) : null}
            </div>
            {log.note ? (
              <p className="mt-1 max-w-[560px] whitespace-pre-wrap text-[13px] leading-relaxed text-text-muted">
                {log.note}
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {confirming ? (
              <form action={deleteTrackerLogAction} className="flex items-center gap-1">
                <input type="hidden" name="id" value={log.id} />
                <span className="text-[12px] text-text-muted">Delete?</span>
                <Button type="submit" variant="ghost" size="sm" className="text-danger">
                  Delete
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </Button>
              </form>
            ) : (
              <>
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirming(true)}
                  className="text-text-muted hover:text-danger"
                >
                  Delete
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function TrackerHistory({
  logs,
  tracker,
  badminton,
}: {
  logs: HistoryLog[];
  tracker: { id: string; kind: string; unit: string };
  badminton: boolean;
}) {
  const activity = useTrackerActivity();
  const rows = activity ? activity.logs : logs;
  const [limit, setLimit] = React.useState(20);
  if (rows.length === 0) {
    return <EmptyState title="No logs yet. Add the first one above." />;
  }
  const visible = rows.slice(0, limit);
  return (
    <div>
      <ul className="divide-y divide-border border-t border-border">
        {visible.map((log) => (
          <LogRow key={log.id} log={log} tracker={tracker} badminton={badminton} />
        ))}
      </ul>
      <ShowMore
        shown={visible.length}
        total={rows.length}
        onShowMore={() => setLimit((value) => value + 20)}
      />
    </div>
  );
}
