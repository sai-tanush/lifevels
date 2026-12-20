"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { areaColorVar } from "@/lib/area-colors";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/lifeos/empty-state";
import { createNoteAction, deleteNoteAction } from "./actions";
import { shortDateLabel } from "./format";

export type FeedNote = {
  id: string;
  date: string;
  text: string;
  fieldName: string | null;
  fieldColor: string | null;
};

function fieldDot(color: string | null): string {
  if (!color) return "var(--area-gray)";
  return areaColorVar(color);
}

function monthLabel(date: string): string {
  const [year, month] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function NoteRow({ note, showDate }: { note: FeedNote; showDate: boolean }) {
  const [confirming, setConfirming] = React.useState(false);
  return (
    <li className="flex items-start justify-between gap-3 py-2 first:pt-1">
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-text">{note.text}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-muted">
          {showDate ? <span className="tabular-nums">{shortDateLabel(note.date)}</span> : null}
          {note.fieldName ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: fieldDot(note.fieldColor) }}
                aria-hidden="true"
              />
              {note.fieldName}
            </span>
          ) : null}
        </div>
      </div>
      {confirming ? (
        <form action={deleteNoteAction} className="flex shrink-0 items-center gap-1">
          <input type="hidden" name="id" value={note.id} />
          <span className="text-[12px] text-text-muted">Delete?</span>
          <Button type="submit" variant="ghost" size="sm" className="h-11 text-danger md:h-8">
            Yes
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-11 md:h-8"
            onClick={() => setConfirming(false)}
          >
            No
          </Button>
        </form>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-11 shrink-0 text-text-muted hover:text-danger md:h-8"
          onClick={() => setConfirming(true)}
          aria-label="Delete note"
        >
          Delete
        </Button>
      )}
    </li>
  );
}

function groupNotesByMonth(notes: FeedNote[]): { key: string; label: string; notes: FeedNote[] }[] {
  const groups: { key: string; label: string; notes: FeedNote[] }[] = [];
  for (const note of notes) {
    const key = note.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.notes.push(note);
    else groups.push({ key, label: monthLabel(note.date), notes: [note] });
  }
  return groups;
}

export function LearningNotesFeed({
  fields,
  today,
  todayNotes,
  recentNotes,
}: {
  fields: { id: string; name: string }[];
  today: string;
  todayNotes: FeedNote[];
  recentNotes: FeedNote[];
}) {
  const [state, formAction, pending] = React.useActionState(createNoteAction, undefined);
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (state?.success) formRef.current?.reset();
  }, [state]);

  return (
    <div className="space-y-6">
      <form ref={formRef} action={formAction} className="space-y-2.5">
        <input type="hidden" name="date" value={today} />
        <div className="space-y-1.5">
          <Label htmlFor="note-text">One thing you learned today</Label>
          <Input
            id="note-text"
            name="text"
            placeholder="e.g. Compound interest is the eighth wonder of the world."
            required
            maxLength={600}
            disabled={pending}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <NativeSelect
            name="fieldId"
            defaultValue=""
            aria-label="Field for this note"
            className="w-auto min-w-[150px]"
            disabled={pending}
          >
            <option value="">No field</option>
            {fields.map((field) => (
              <option key={field.id} value={field.id}>
                {field.name}
              </option>
            ))}
          </NativeSelect>
          <Button type="submit" disabled={pending} className="h-11 md:h-9">
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {pending ? "Saving…" : "Add note"}
          </Button>
          {state?.error ? (
            <p role="alert" className="text-[12px] text-danger">
              {state.error}
            </p>
          ) : null}
          {state?.success ? (
            <p role="status" className="text-[12px] text-success">
              {state.success}
            </p>
          ) : null}
        </div>
      </form>

      <div>
        <h3 className="text-[13px] font-medium text-text-muted">Today</h3>
        {todayNotes.length > 0 ? (
          <ul className="mt-2 divide-y divide-border border-t border-border">
            {todayNotes.map((note) => (
              <NoteRow key={note.id} note={note} showDate={false} />
            ))}
          </ul>
        ) : (
          <EmptyState title="Nothing noted today yet. Write one line above when something clicks." />
        )}
      </div>

      {recentNotes.length > 0 ? (
        <div className="space-y-5">
          {groupNotesByMonth(recentNotes).map((group) => (
            <div key={group.key}>
              <h3 className="text-[12px] font-medium text-text-muted">{group.label}</h3>
              <ul className="mt-1.5 divide-y divide-border border-t border-border">
                {group.notes.map((note) => (
                  <NoteRow key={note.id} note={note} showDate />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
