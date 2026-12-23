"use client";

import * as React from "react";
import { Check, IndianRupee, Pencil, Undo2, X } from "lucide-react";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { AgentProposalView } from "@/lib/agent-chat-types";
import {
  applyProposal,
  rejectProposal,
  undoAction,
  updateProposalInput,
} from "@/server/actions/agent";

const TOOL_FIELDS: Record<string, string[]> = {
  add_task: ["title", "dueDate", "priority", "description"],
  complete_task: ["task"],
  reschedule_task: ["task", "dueDate"],
  log_habit: ["habit", "value", "date"],
  add_journal: ["text"],
  add_win: ["text"],
  add_expense: ["amount", "account", "category", "date", "note"],
  add_income: ["amount", "account", "category", "date", "note"],
  log_workout: ["exercise", "sets"],
};

const FIELD_LABELS: Record<string, string> = {
  title: "Title",
  dueDate: "Due date",
  priority: "Priority",
  description: "Notes",
  task: "Task",
  habit: "Habit",
  value: "Value",
  date: "Date",
  text: "Text",
  amount: "Amount (₹)",
  account: "Account",
  category: "Category",
  note: "Note",
  exercise: "Exercise",
  sets: "Sets (JSON)",
};

const LONG_TEXT_FIELDS = new Set(["description", "note", "text"]);
const NUMBER_FIELDS = new Set(["amount", "value", "limit"]);
const ASSUMED_SUFFIX = /\s*\(assumed\)\s*$/i;

export type PreviewField = { label: string | null; value: string };

/** Splits preview lines such as "Due: 2027-06-02" into definition-list fields. */
export function parsePreviewFields(lines: string[] | undefined): PreviewField[] {
  return (lines ?? []).map((line) => {
    const index = line.indexOf(":");
    if (index > 0) {
      return { label: line.slice(0, index).trim(), value: line.slice(index + 1).trim() };
    }
    return { label: null, value: line };
  });
}

const FIELD_LABEL_ALIASES: Record<string, string> = {
  due: "dueDate",
  note: "note",
};

export function fieldKeyForLabel(label: string | null): string | null {
  if (!label) return null;
  const lower = label.toLowerCase();
  if (FIELD_LABEL_ALIASES[lower]) return FIELD_LABEL_ALIASES[lower];
  for (const [key, value] of Object.entries(FIELD_LABELS)) {
    if (value.toLowerCase() === lower) return key;
  }
  return lower.replace(/\s+/g, "");
}

/** Returns the input field key when this preview line is marked as assumed. */
export function assumedKeyForField(
  field: PreviewField,
  assumed: readonly string[] | undefined,
): string | null {
  const key = fieldKeyForLabel(field.label);
  const listed = (assumed ?? []).some((entry) => {
    const lower = entry.toLowerCase();
    return lower === key || lower === (field.label ?? "").toLowerCase();
  });
  const suffixed = ASSUMED_SUFFIX.test(field.value);
  if (!listed && !suffixed) return null;
  return key ?? field.label?.toLowerCase() ?? "assumed";
}

export function stripAssumedSuffix(value: string): string {
  return value.replace(ASSUMED_SUFFIX, "").trim();
}

export type ProposalSnapshot = {
  status: string;
  input: string;
  preview: string;
};

export function proposalSnapshot(
  proposal: Pick<AgentProposalView, "status" | "input" | "preview">,
): ProposalSnapshot {
  return {
    status: proposal.status,
    input: JSON.stringify(proposal.input ?? {}),
    preview: JSON.stringify(proposal.preview ?? null),
  };
}

/** Proposal ids whose input or preview changed while still waiting for confirmation. */
export function proposalsUpdatedSince(
  previous: ReadonlyMap<string, ProposalSnapshot>,
  next: readonly Pick<AgentProposalView, "id" | "status" | "input" | "preview">[],
): string[] {
  const updated: string[] = [];
  for (const proposal of next) {
    const before = previous.get(proposal.id);
    if (!before) continue;
    if (before.status !== "proposed" || proposal.status !== "proposed") continue;
    const now = proposalSnapshot(proposal);
    if (before.input !== now.input || before.preview !== now.preview) {
      updated.push(proposal.id);
    }
  }
  return updated;
}

function isAmountField(field: PreviewField): boolean {
  return (
    Boolean(field.label && field.label.toLowerCase().startsWith("amount")) ||
    field.value.startsWith("₹")
  );
}

function statusLabel(status: string): string {
  if (status === "applied") return "Applied";
  if (status === "rejected") return "Rejected";
  if (status === "undone") return "Undone";
  if (status === "expired") return "Expired";
  if (status === "failed") return "Failed";
  return "Proposed";
}

function StatusNote({ proposal }: { proposal: AgentProposalView }) {
  if (proposal.status === "rejected") {
    return <p className="mt-2 text-[12px] text-text-muted">Rejected. Nothing changed.</p>;
  }
  if (proposal.status === "undone") {
    return <p className="mt-2 text-[12px] text-text-muted">Undone. The change was reversed.</p>;
  }
  if (proposal.status === "expired") {
    return <p className="mt-2 text-[12px] text-text-muted">Expired. Ask again to make a new change.</p>;
  }
  if (proposal.status === "failed") {
    const error =
      typeof proposal.result?.error === "string"
        ? proposal.result.error
        : "This change couldn't be applied.";
    return <p className="mt-2 text-[12px] leading-relaxed text-danger">{error}</p>;
  }
  return null;
}

function EditProposalForm({
  proposal,
  focusField,
  onSaved,
  onCancel,
}: {
  proposal: AgentProposalView;
  focusField?: string | null;
  onSaved: (action: AgentProposalView) => void;
  onCancel: () => void;
}) {
  const fields = React.useMemo(() => {
    const known = TOOL_FIELDS[proposal.tool] ?? [];
    const existing = Object.keys(proposal.input ?? {});
    const merged: string[] = [...known];
    for (const key of existing) {
      if (!merged.includes(key)) merged.push(key);
    }
    return merged;
  }, [proposal.input, proposal.tool]);

  const [values, setValues] = React.useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const key of fields) {
      const raw = proposal.input?.[key];
      if (raw === undefined || raw === null) initial[key] = "";
      else if (typeof raw === "object") initial[key] = JSON.stringify(raw, null, 2);
      else initial[key] = String(raw);
    }
    return initial;
  });
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fieldRefs = React.useRef<Record<string, HTMLElement | null>>({});

  React.useEffect(() => {
    if (!focusField) return;
    const target = fieldRefs.current[focusField];
    if (!target) return;
    const frame = window.requestAnimationFrame(() => {
      target.focus();
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        target.select();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusField]);

  function setField(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, unknown> = {};
    for (const key of fields) {
      const raw = values[key] ?? "";
      const trimmed = raw.trim();
      if (trimmed === "") continue;
      if (key === "sets") {
        try {
          next[key] = JSON.parse(trimmed);
        } catch {
          setError('Sets need valid JSON, like [{"reps": 8, "weightKg": 40}].');
          return;
        }
      } else if (NUMBER_FIELDS.has(key)) {
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) {
          setError(`${FIELD_LABELS[key] ?? key} must be a number.`);
          return;
        }
        next[key] = parsed;
      } else if (proposal.input?.[key] !== undefined && typeof proposal.input[key] === "boolean") {
        next[key] = trimmed === "true";
      } else {
        next[key] = raw;
      }
    }
    setPending(true);
    setError(null);
    const result = await updateProposalInput({ id: proposal.id, input: next });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSaved(result.action);
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {fields.map((key) => {
        const id = `proposal-edit-${proposal.id}-${key}`;
        const label = FIELD_LABELS[key] ?? key;
        const value = values[key] ?? "";
        return (
          <div key={key} className="space-y-1.5">
            <Label htmlFor={id}>{label}</Label>
            {key === "priority" ? (
              <NativeSelect
                id={id}
                ref={(element) => {
                  fieldRefs.current[key] = element;
                }}
                value={value || "medium"}
                onChange={(event) => setField(key, event.target.value)}
                disabled={pending}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </NativeSelect>
            ) : key === "sets" || LONG_TEXT_FIELDS.has(key) ? (
              <Textarea
                id={id}
                ref={(element) => {
                  fieldRefs.current[key] = element;
                }}
                value={value}
                onChange={(event) => setField(key, event.target.value)}
                disabled={pending}
                rows={key === "sets" ? 4 : 2}
                className={key === "sets" ? "font-mono text-[12px]" : undefined}
              />
            ) : (
              <Input
                id={id}
                ref={(element) => {
                  fieldRefs.current[key] = element;
                }}
                value={value}
                inputMode={NUMBER_FIELDS.has(key) ? "decimal" : undefined}
                onChange={(event) => setField(key, event.target.value)}
                disabled={pending}
              />
            )}
          </div>
        );
      })}
      {error ? (
        <p role="alert" className="text-[13px] leading-snug text-danger">
          {error}
        </p>
      ) : null}
      <div className="sticky bottom-0 -mx-4 mt-2 grid grid-cols-2 gap-2 border-t border-border bg-bg px-4 py-3 md:static md:mx-0 md:flex md:justify-end md:border-0 md:bg-transparent md:px-0 md:py-0">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCancel}
          disabled={pending}
          className="w-full md:w-auto"
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending} className="w-full md:w-auto">
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

export function ProposalCard({
  proposal,
  onUpdated,
  updated = false,
}: {
  proposal: AgentProposalView;
  onUpdated: (action: AgentProposalView) => void;
  updated?: boolean;
}) {
  const [pending, setPending] = React.useState<"apply" | "reject" | "undo" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [editField, setEditField] = React.useState<string | null>(null);
  const preview = proposal.preview;
  const money = proposal.risk === "money" || preview?.risk === "money";
  const fields = parsePreviewFields(preview?.lines);
  const muted = proposal.status === "rejected";

  function openEdit(field: string | null = null) {
    setEditField(field);
    setEditing(true);
  }

  async function run(kind: "apply" | "reject" | "undo") {
    setPending(kind);
    setError(null);
    const result =
      kind === "apply"
        ? await applyProposal(proposal.id)
        : kind === "reject"
          ? await rejectProposal(proposal.id)
          : await undoAction(proposal.id);
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onUpdated(result.action);
  }

  return (
    <div
      data-testid={`proposal-card-${proposal.id}`}
      data-status={proposal.status}
      data-risk={proposal.risk ?? preview?.risk ?? "write"}
      aria-busy={pending !== null}
      className="relative overflow-hidden rounded-xl border border-border bg-bg p-3 text-start"
    >
      {money ? (
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-warning" />
      ) : null}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "break-words text-[14px] font-semibold leading-snug [overflow-wrap:anywhere]",
              muted ? "text-text-muted" : "text-text",
            )}
          >
            {preview?.title ?? "Change"}
          </p>
          {updated ? (
            <p
              role="status"
              data-testid="proposal-updated"
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium leading-none text-accent-text"
            >
              <Check className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              Updated
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          {money ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-bg px-2 py-0.5 text-[11px] font-medium leading-none text-warning">
              <IndianRupee className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              Money
            </span>
          ) : null}
          {proposal.status !== "applied" ? (
            <span
              className={cn(
                "inline-flex items-center rounded-full border border-border bg-bg px-2 py-0.5 text-[11px] font-medium leading-none",
                proposal.status === "failed" ? "text-danger" : "text-text-muted",
              )}
            >
              {statusLabel(proposal.status)}
            </span>
          ) : null}
        </div>
      </div>

      {fields.length > 0 ? (
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12px] leading-relaxed">
          {fields.map((field, index) => {
            const amount = isAmountField(field);
            if (!field.label) {
              return (
                <React.Fragment key={`${proposal.id}-field-${index}`}>
                  <dt className="sr-only">Detail</dt>
                  <dd className="col-span-2 break-words text-text-muted [overflow-wrap:anywhere]">
                    {field.value}
                  </dd>
                </React.Fragment>
              );
            }
            const assumedKey = assumedKeyForField(field, preview?.assumed);
            const displayValue = assumedKey ? stripAssumedSuffix(field.value) : field.value;
            return (
              <React.Fragment key={`${proposal.id}-field-${index}`}>
                <dt className="whitespace-nowrap text-text-muted">{field.label}</dt>
                <dd
                  className={cn(
                    "min-w-0 break-words [overflow-wrap:anywhere]",
                    amount ? "font-semibold tabular-nums" : null,
                    muted ? "text-text-muted" : "text-text",
                  )}
                >
                  {assumedKey ? (
                    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <span className="break-words [overflow-wrap:anywhere]">
                        {displayValue}
                      </span>
                      <span
                        data-testid="assumed-tag"
                        className="inline-flex items-center rounded-[4px] border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[11px] font-medium leading-none text-warning"
                      >
                        Assumed
                      </span>
                      <button
                        type="button"
                        onClick={() => openEdit(assumedKey)}
                        aria-label={`Change ${field.label ?? assumedKey}`}
                        data-testid={`assumed-change-${assumedKey}`}
                        className="-my-2 inline-flex min-h-11 items-center rounded-md px-1.5 text-[12px] font-medium text-accent-text underline-offset-2 transition-colors duration-150 ease-out hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:my-0 lg:min-h-8"
                      >
                        Change
                      </button>
                    </span>
                  ) : (
                    displayValue
                  )}
                </dd>
              </React.Fragment>
            );
          })}
        </dl>
      ) : null}

      {proposal.status === "proposed" ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            onClick={() => run("apply")}
            disabled={pending !== null}
            aria-label={`${pending === "apply" ? "Applying" : "Confirm"} ${preview?.title ?? "change"}`}
          >
            <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {pending === "apply" ? "Applying…" : "Confirm"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openEdit(null)}
            disabled={pending !== null}
            aria-label={`Edit ${preview?.title ?? "change"}`}
          >
            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => run("reject")}
            disabled={pending !== null}
            aria-label={`${pending === "reject" ? "Rejecting" : "Reject"} ${preview?.title ?? "change"}`}
            className="text-text-muted hover:text-text"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {pending === "reject" ? "Rejecting…" : "Reject"}
          </Button>
        </div>
      ) : null}

      {proposal.status === "applied" ? (
        <div
          className="mt-3 flex flex-wrap items-center gap-1.5"
          data-testid={proposal.autoApplied ? "auto-applied-line" : undefined}
        >
          <span
            role="status"
            className="inline-flex items-center gap-1 rounded-full border border-success/30 px-2 py-0.5 text-[11px] font-medium leading-none text-success"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            {proposal.autoApplied ? "Done." : "Applied."}
          </span>
          {proposal.canUndo ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => run("undo")}
              disabled={pending !== null}
              aria-label={`${pending === "undo" ? "Undoing" : "Undo"} ${preview?.title ?? "action"}`}
              className="px-2 text-accent-text underline-offset-4 hover:bg-transparent hover:underline"
            >
              <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {pending === "undo" ? "Undoing…" : "Undo"}
            </Button>
          ) : null}
        </div>
      ) : null}

      <StatusNote proposal={proposal} />

      {error ? (
        <p role="alert" className="mt-2 text-[12px] leading-snug text-danger">
          {error}
        </p>
      ) : null}

      <ResponsiveSheet
        open={editing}
        onOpenChange={(next) => {
          setEditing(next);
          if (!next) setEditField(null);
        }}
        title="Edit change"
        description="Change the details, then save. Nothing changes until you press Confirm."
      >
        <EditProposalForm
          proposal={proposal}
          focusField={editField}
          onCancel={() => {
            setEditing(false);
            setEditField(null);
          }}
          onSaved={(action) => {
            setEditing(false);
            setEditField(null);
            onUpdated(action);
          }}
        />
      </ResponsiveSheet>
    </div>
  );
}
