"use client";

import * as React from "react";
import { ExternalLink, Plus } from "lucide-react";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/dates";
import { formatPercent } from "@/lib/format";
import {
  BOARD_STATUSES,
  ITEM_STATUS_FORM_OPTIONS,
  LEARNING_TYPE_OPTIONS,
  TYPE_LABELS,
} from "./format";
import { createItemAction, deleteItemAction, updateItemAction } from "./actions";

export type BoardItem = {
  id: string;
  title: string;
  type: string;
  status: string;
  progressPct: number;
  url: string | null;
  notes: string | null;
  startedAt: string | null;
  finishedAt: string | null;
};

function ItemCard({ item, fieldColor }: { item: BoardItem; fieldColor: string }) {
  const uid = React.useId();
  const [editing, setEditing] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [state, formAction, pending] = React.useActionState(updateItemAction, undefined);

  React.useEffect(() => {
    if (state?.success) setEditing(false);
  }, [state]);

  if (editing) {
    return (
      <li className="rounded-md border border-border p-3">
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="id" value={item.id} />
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-item-title-${item.id}`}>Title</Label>
            <Input
              id={`${uid}-item-title-${item.id}`}
              name="title"
              defaultValue={item.title}
              required
              maxLength={120}
              disabled={pending}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-item-type-${item.id}`}>Type</Label>
              <NativeSelect
                id={`${uid}-item-type-${item.id}`}
                name="type"
                defaultValue={item.type}
                disabled={pending}
              >
                {LEARNING_TYPE_OPTIONS.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABELS[type]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-item-status-${item.id}`}>Status</Label>
              <NativeSelect
                id={`${uid}-item-status-${item.id}`}
                name="status"
                defaultValue={item.status}
                disabled={pending}
              >
                {ITEM_STATUS_FORM_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-item-progress-${item.id}`}>Progress %</Label>
              <Input
                id={`${uid}-item-progress-${item.id}`}
                name="progressPct"
                type="number"
                inputMode="numeric"
                min="0"
                max="100"
                step="1"
                defaultValue={item.progressPct}
                disabled={pending}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-item-started-${item.id}`}>Started</Label>
              <Input
                id={`${uid}-item-started-${item.id}`}
                name="startedAt"
                type="date"
                defaultValue={item.startedAt ?? ""}
                disabled={pending}
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor={`${uid}-item-finished-${item.id}`}>Finished</Label>
              <Input
                id={`${uid}-item-finished-${item.id}`}
                name="finishedAt"
                type="date"
                defaultValue={item.finishedAt ?? ""}
                disabled={pending}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-item-url-${item.id}`}>URL</Label>
            <Input
              id={`${uid}-item-url-${item.id}`}
              name="url"
              type="url"
              placeholder="https://…"
              defaultValue={item.url ?? ""}
              maxLength={500}
              disabled={pending}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-item-notes-${item.id}`}>Notes</Label>
            <Textarea
              id={`${uid}-item-notes-${item.id}`}
              name="notes"
              defaultValue={item.notes ?? ""}
              maxLength={1000}
              disabled={pending}
              className="min-h-[60px]"
            />
          </div>
          <p className="text-[12px] text-text-muted">
            Marking done sets progress to 100% and fills in the finished date.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={pending} className="h-11 lg:h-9">
              {pending ? "Saving…" : "Save item"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEditing(false)}
              disabled={pending}
              className="h-11 lg:h-9"
            >
              Cancel
            </Button>
            {state?.error ? (
              <p role="alert" className="text-[12px] text-danger">
                {state.error}
              </p>
            ) : null}
          </div>
        </form>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          {confirming ? (
            <form action={deleteItemAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={item.id} />
              <span className="text-[12px] text-text-muted">Delete item and its sessions?</span>
              <Button type="submit" variant="destructive" size="sm" className="h-11 lg:h-8">
                Delete
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-11 lg:h-8"
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
            </form>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 text-text-muted hover:text-danger lg:h-8"
              onClick={() => setConfirming(true)}
            >
              Delete item
            </Button>
          )}
        </div>
      </li>
    );
  }

  return (
    <li className="rounded-md border border-border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[11px] font-medium text-text-muted">
            {TYPE_LABELS[item.type] ?? item.type}
          </span>
          <h4 className="mt-0.5 break-words text-[13px] font-medium leading-snug text-text">
            {item.title}
          </h4>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-11 shrink-0 px-2 lg:h-8"
          onClick={() => setEditing(true)}
        >
          Edit
        </Button>
      </div>

      <div className="mt-2.5 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <ProgressBar
            value={item.progressPct}
            max={100}
            hideLabel
            label={`${item.title} progress`}
            color={fieldColor}
          />
        </div>
        <span className="shrink-0 text-[11px] tabular-nums text-text-muted">
          {formatPercent(item.progressPct)}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-muted">
        {item.status === "completed" && item.finishedAt ? (
          <span>Done {formatDate(item.finishedAt)}</span>
        ) : item.status === "in_progress" && item.startedAt ? (
          <span>Started {formatDate(item.startedAt)}</span>
        ) : null}
        {item.url ? (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[12px] text-accent-text underline underline-offset-2 hover:text-accent-hover"
          >
            Open link
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </a>
        ) : null}
      </div>
    </li>
  );
}

export function LearningBoard({
  fieldId,
  fieldColor,
  items,
}: {
  fieldId: string;
  fieldColor: string;
  items: BoardItem[];
}) {
  const uid = React.useId();
  const [state, formAction, pending] = React.useActionState(createItemAction, undefined);
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (state?.success) formRef.current?.reset();
  }, [state]);

  const dropped = items.filter((item) => item.status === "dropped");

  return (
    <div className="space-y-6">
      <details className="group" open={items.length === 0}>
        <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
          <Plus
            className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-45"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Add item
        </summary>
        <form ref={formRef} action={formAction} className="mt-4 space-y-3">
          <input type="hidden" name="fieldId" value={fieldId} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
              <Label htmlFor={`${uid}-new-item-title`}>Title</Label>
              <Input
                id={`${uid}-new-item-title`}
                name="title"
                placeholder="e.g. Designing Data-Intensive Applications"
                required
                maxLength={120}
                disabled={pending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-new-item-type`}>Type</Label>
              <NativeSelect
                id={`${uid}-new-item-type`}
                name="type"
                defaultValue="course"
                disabled={pending}
              >
                {LEARNING_TYPE_OPTIONS.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABELS[type]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-new-item-status`}>Status</Label>
              <NativeSelect
                id={`${uid}-new-item-status`}
                name="status"
                defaultValue="planned"
                disabled={pending}
              >
                {ITEM_STATUS_FORM_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-new-item-progress`}>Progress %</Label>
              <Input
                id={`${uid}-new-item-progress`}
                name="progressPct"
                type="number"
                inputMode="numeric"
                min="0"
                max="100"
                step="1"
                placeholder="0"
                disabled={pending}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label htmlFor={`${uid}-new-item-url`}>URL (optional)</Label>
              <Input
                id={`${uid}-new-item-url`}
                name="url"
                type="url"
                placeholder="https://…"
                maxLength={500}
                disabled={pending}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
              <Label htmlFor={`${uid}-new-item-notes`}>Notes (optional)</Label>
              <Textarea
                id={`${uid}-new-item-notes`}
                name="notes"
                placeholder="Why this, what you want out of it"
                maxLength={1000}
                disabled={pending}
                className="min-h-[60px]"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending} className="h-11 lg:h-9">
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {pending ? "Adding…" : "Add item"}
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
      </details>

      <div className="grid gap-x-5 gap-y-6 @min-[720px]:grid-cols-3">
        {BOARD_STATUSES.map((column) => {
          const columnItems = items.filter((item) => item.status === column.status);
          return (
            <div key={column.status} className="min-w-0">
              <div className="mb-2.5 flex items-baseline justify-between gap-2 border-b border-border pb-2">
                <h3 className="text-[13px] font-medium text-text">{column.label}</h3>
                <span className="text-[12px] tabular-nums text-text-muted">
                  {columnItems.length}
                </span>
              </div>
              {columnItems.length > 0 ? (
                <ul className="space-y-2.5">
                  {columnItems.map((item) => (
                    <ItemCard key={item.id} item={item} fieldColor={fieldColor} />
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] text-text-muted">
                  {column.status === "planned"
                    ? "Nothing planned yet."
                    : column.status === "in_progress"
                      ? "Nothing in progress right now."
                      : "Nothing finished yet."}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {dropped.length > 0 ? (
        <details>
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
            Dropped ({dropped.length})
          </summary>
          <ul className="mt-3 space-y-2.5">
            {dropped.map((item) => (
              <ItemCard key={item.id} item={item} fieldColor={fieldColor} />
            ))}
          </ul>
        </details>
      ) : null}

      <p className="text-[12px] text-text-muted">
        Statuses: {BOARD_STATUSES.map((column) => column.label).join(" · ")}. Marking an item done
        awards XP once.
      </p>
    </div>
  );
}
