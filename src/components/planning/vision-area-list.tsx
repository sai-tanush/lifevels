"use client";

import * as React from "react";
import { Textarea } from "@/components/ui/input";
import { areaColorVar } from "@/lib/area-colors";
import { resolveIcon } from "@/lib/icons";
import { saveAreaVisionAction } from "@/app/(lifeos)/vision/actions";
import type { VisionAreaOption } from "./vision-form";

type AreaVisionItem = VisionAreaOption & { statement: string };

export function AreaVisionList({ year, areas }: { year: number; areas: AreaVisionItem[] }) {
  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(areas.map((area) => [area.id, area.statement])),
  );

  React.useEffect(() => {
    setValues(Object.fromEntries(areas.map((area) => [area.id, area.statement])));
  }, [areas]);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [status, setStatus] = React.useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const savedTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    };
  }, []);

  const startEditing = (areaId: string) => {
    if (editingId === areaId) return;
    setEditingId(areaId);
    setDraft(values[areaId] ?? "");
    setError(null);
    setStatus("idle");
  };

  const cancel = () => {
    setEditingId(null);
    setError(null);
    setStatus("idle");
  };

  const save = (areaId: string) => {
    if (editingId !== areaId || status === "saving") return;
    const next = draft.trim();
    const previous = values[areaId] ?? "";
    setEditingId(null);
    if (next === previous) {
      setStatus("idle");
      return;
    }
    setStatus("saving");
    setError(null);
    startTransition(async () => {
      const result = await saveAreaVisionAction({ year, areaId, statement: next });
      if (result?.error) {
        setError(result.error);
        setStatus("error");
        return;
      }
      setValues((current) => ({ ...current, [areaId]: next }));
      setStatus("saved");
      if (savedTimer.current) clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setStatus("idle"), 1800);
    });
  };

  return (
    <div>
      <div className="mt-3 divide-y divide-border">
        {areas.map((area) => {
          const Icon = resolveIcon(area.icon);
          const statement = values[area.id] ?? "";
          const editing = editingId === area.id;
          return (
            <div
              key={area.id}
              className="grid gap-1.5 py-4 md:grid-cols-[180px_minmax(0,1fr)] md:gap-6"
            >
              <div className="flex items-center gap-2 md:items-start md:pt-1">
                <Icon
                  className="h-4 w-4 shrink-0 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="flex items-center gap-2 text-[13px] font-medium text-text">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: areaColorVar(area.color) }}
                    aria-hidden="true"
                  />
                  {area.name}
                </span>
              </div>
              {editing ? (
                <Textarea
                  autoFocus
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={() => save(area.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      cancel();
                    } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault();
                      save(area.id);
                    }
                  }}
                  rows={2}
                  maxLength={2000}
                  aria-label={`Vision for ${area.name}`}
                  placeholder={`A good year in ${area.name}.`}
                  className="min-h-[68px] leading-relaxed"
                />
              ) : statement ? (
                <button
                  type="button"
                  onClick={() => startEditing(area.id)}
                  className="-mx-2 rounded-md px-2 py-1 text-left text-[14px] leading-relaxed text-text transition-colors duration-150 ease-out hover:bg-bg-subtle"
                >
                  <span className="sr-only">Edit vision for {area.name}: </span>
                  <span className="whitespace-pre-line">{statement}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startEditing(area.id)}
                  className="-mx-2 flex min-h-11 items-center rounded-md px-2 text-left text-[13px] text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:min-h-[34px]"
                >
                  Write a vision for {area.name}…
                </button>
              )}
            </div>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[12px] text-danger">
          {error}
        </p>
      ) : status === "saving" || status === "saved" ? (
        <p role="status" className="mt-2 text-[12px] text-text-muted">
          {status === "saving" ? "Saving…" : "Saved"}
        </p>
      ) : null}
    </div>
  );
}
