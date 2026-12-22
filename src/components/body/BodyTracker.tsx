"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Section } from "@/components/lifeos/section";
import { ShowMore } from "@/components/lifeos/show-more";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/dates";
import { BodyLogForm, type BodyLogDraft } from "./BodyLogForm";
import { deleteBodyMetricAction } from "./actions";
import { formatMetric } from "./format";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { useToast } from "@/components/lifeos/toast";

export type BodyHistoryRow = {
  id: string;
  date: string;
  weight: number | null;
  bodyFat: number | null;
  waist: number | null;
  chest: number | null;
  arm: number | null;
  sleepHours: number | null;
  steps: number | null;
  note: string | null;
};

type HistoryValue = {
  label: string;
  short: string;
  unit: string;
  value: number | null;
};

function rowValues(row: BodyHistoryRow): HistoryValue[] {
  return [
    { label: "Weight", short: "Weight", unit: "kg", value: row.weight },
    { label: "Body fat", short: "Body fat", unit: "%", value: row.bodyFat },
    { label: "Waist", short: "Waist", unit: "cm", value: row.waist },
    { label: "Chest", short: "Chest", unit: "cm", value: row.chest },
    { label: "Arm", short: "Arm", unit: "cm", value: row.arm },
    { label: "Sleep", short: "Sleep", unit: "h", value: row.sleepHours },
    { label: "Steps", short: "Steps", unit: "", value: row.steps },
  ];
}

function DeleteRowButton({ id }: { id: string }) {
  const [confirming, setConfirming] = React.useState(false);
  if (confirming) {
    return (
      <form action={deleteBodyMetricAction} className="inline-flex items-center gap-1">
        <input type="hidden" name="id" value={id} />
        <span className="text-[12px] text-text-muted">Delete?</span>
        <Button type="submit" variant="ghost" size="sm" className="h-11 text-danger lg:h-8">
          Yes
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-11 lg:h-8"
          onClick={() => setConfirming(false)}
        >
          No
        </Button>
      </form>
    );
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-11 text-text-muted hover:text-danger lg:h-8"
      onClick={() => setConfirming(true)}
      aria-label="Delete entry"
    >
      <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      <span className="md:hidden">Delete</span>
    </Button>
  );
}

export function BodyTracker({ today, rows }: { today: string; rows: BodyHistoryRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = React.useState<BodyHistoryRow | null>(null);
  const [formKey, setFormKey] = React.useState(0);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [limit, setLimit] = React.useState(20);
  const [optimisticRows, setOptimisticRows] = React.useState<BodyLogDraft[]>([]);

  React.useEffect(() => {
    setOptimisticRows([]);
  }, [rows]);

  const displayRows = React.useMemo(() => {
    if (optimisticRows.length === 0) return rows;
    const byDate = new Map<string, BodyHistoryRow>();
    for (const row of rows) byDate.set(row.date, row);
    for (const draft of optimisticRows) {
      byDate.set(draft.date, { ...draft, id: `optimistic-${draft.date}` });
    }
    return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [rows, optimisticRows]);

  const visibleRows = displayRows.slice(0, limit);

  const notify = React.useCallback(
    (input: { message: string; tone?: "default" | "error" }) => {
      if (input.tone === "error") toast.error(input.message);
      else toast.success(input.message);
    },
    [toast],
  );

  const clearEditing = React.useCallback(() => {
    setEditing(null);
    setFormKey((value) => value + 1);
  }, []);

  const handleSaved = React.useCallback(() => {
    setSheetOpen(false);
    setEditing(null);
    setFormKey((value) => value + 1);
    router.refresh();
  }, [router]);

  const handleOptimistic = React.useCallback((draft: BodyLogDraft) => {
    setOptimisticRows((prev) => [...prev.filter((row) => row.date !== draft.date), draft]);
  }, []);

  const handleOptimisticFailed = React.useCallback((draft: BodyLogDraft) => {
    setOptimisticRows((prev) => prev.filter((row) => row.date !== draft.date));
  }, []);

  const isMobile = () =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

  const openNewLog = React.useCallback(() => {
    setEditing(null);
    setFormKey((value) => value + 1);
    if (isMobile()) {
      setSheetOpen(true);
      return;
    }
    document.getElementById("body-log")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  React.useEffect(() => {
    const onOpen = () => openNewLog();
    window.addEventListener("body:log-open", onOpen);
    return () => window.removeEventListener("body:log-open", onOpen);
  }, [openNewLog]);

  function startEditing(row: BodyHistoryRow) {
    setEditing(row);
    setFormKey((value) => value + 1);
    if (isMobile()) {
      setSheetOpen(true);
      return;
    }
    document.getElementById("body-log")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const sheetInitial = editing
    ? {
        date: editing.date,
        weight: editing.weight,
        bodyFat: editing.bodyFat,
        waist: editing.waist,
        chest: editing.chest,
        arm: editing.arm,
        sleepHours: editing.sleepHours,
        steps: editing.steps,
        note: editing.note,
      }
    : null;

  return (
    <>
      <Section
        id="body-log"
        title="Log metrics"
        description="One entry per day."
        className="hidden md:block"
      >
        <BodyLogForm
          key={formKey}
          today={today}
          initial={
            editing
              ? {
                  date: editing.date,
                  weight: editing.weight,
                  bodyFat: editing.bodyFat,
                  waist: editing.waist,
                  chest: editing.chest,
                  arm: editing.arm,
                  sleepHours: editing.sleepHours,
                  steps: editing.steps,
                  note: editing.note,
                }
              : null
          }
          onSaved={handleSaved}
          onClearEdit={clearEditing}
          onOptimistic={handleOptimistic}
          onOptimisticFailed={handleOptimisticFailed}
          notify={notify}
        />
      </Section>

      <Section
        title="History"
        description={`${displayRows.length} ${displayRows.length === 1 ? "day" : "days"} logged, newest first.`}
        action={
          displayRows.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="md:hidden"
              onClick={openNewLog}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Log metrics
            </Button>
          ) : undefined
        }
      >
        {displayRows.length === 0 ? (
          <EmptyState title="No entries yet. Log today's metrics to start your trend." />
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {visibleRows.map((row) => (
                <li key={row.id} className="py-3 first:pt-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium tabular-nums text-text">
                        {formatDate(row.date)}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] tabular-nums text-text-muted">
                        {rowValues(row)
                          .filter((item) => item.value != null)
                          .map((item) => (
                            <span key={item.label}>
                              {item.short}{" "}
                              <span className="text-text">
                                {formatMetric(item.value as number)}
                                {item.unit === "%" ? "%" : item.unit ? ` ${item.unit}` : ""}
                              </span>
                            </span>
                          ))}
                      </div>
                      {row.note ? (
                        <p className="mt-1 text-[12px] leading-relaxed text-text-muted">
                          {row.note}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-11 lg:h-8"
                      onClick={() => startEditing(row)}
                    >
                      <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      Edit
                    </Button>
                    <DeleteRowButton id={row.id} />
                  </div>
                </li>
              ))}
            </ul>

            <div className="hidden overflow-x-auto [contain:paint] md:block">
              <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[12px] text-text-muted">
                    <th className="py-2 pr-3 font-medium">Date</th>
                    {rowValues(displayRows[0]).map((column) => (
                      <th key={column.label} className="py-2 pr-3 text-right font-medium">
                        {column.label}
                        {column.unit ? ` (${column.unit})` : ""}
                      </th>
                    ))}
                    <th className="py-2 text-right font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleRows.map((row) => (
                    <tr
                      key={row.id}
                      className="align-top transition-colors duration-150 ease-out hover:bg-bg-subtle"
                    >
                      <td className="py-2.5 pr-3">
                        <span className="tabular-nums text-text">{formatDate(row.date)}</span>
                        {row.note ? (
                          <p className="mt-0.5 max-w-[180px] truncate text-[12px] text-text-muted">
                            {row.note}
                          </p>
                        ) : null}
                      </td>
                      {rowValues(row).map((item) => (
                        <td
                          key={item.label}
                          className="py-2.5 pr-3 text-right tabular-nums text-text"
                        >
                          {item.value != null ? formatMetric(item.value) : "—"}
                        </td>
                      ))}
                      <td className="py-2 pr-0 text-right">
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-11 lg:h-8"
                            onClick={() => startEditing(row)}
                          >
                            <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            Edit
                          </Button>
                          <DeleteRowButton id={row.id} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <ShowMore
          shown={visibleRows.length}
          total={displayRows.length}
          onShowMore={() => setLimit((value) => value + 20)}
        />
      </Section>

      <ResponsiveSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (!open) {
            setEditing(null);
            setFormKey((value) => value + 1);
          }
        }}
        title={editing ? "Edit metrics" : "Log metrics"}
        description="One entry per day. Leave a field blank to skip it."
      >
        <BodyLogForm
          key={formKey}
          today={today}
          initial={sheetInitial}
          onSaved={handleSaved}
          onClearEdit={() => {
            setEditing(null);
            setFormKey((value) => value + 1);
          }}
          onOptimistic={handleOptimistic}
          onOptimisticFailed={handleOptimisticFailed}
          notify={notify}
        />
      </ResponsiveSheet>
    </>
  );
}
