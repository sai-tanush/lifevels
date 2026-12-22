"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, Play, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  applyAgentActionFromSettings,
  rejectAgentActionFromSettings,
  undoAgentActionFromSettings,
} from "@/app/(lifeos)/settings/agent/actions";

export type AgentActionDetailData = {
  id: string;
  source: string;
  tool: string;
  risk: string | null;
  status: string;
  requestText: string | null;
  input: Record<string, unknown>;
  preview: { title: string; lines: string[]; risk: string } | null;
  result: Record<string, unknown> | null;
  createdAt: string;
  appliedAt: string | null;
  undoable: boolean;
  tokenPrefix: string | null;
};

const STATUS_LABELS: Record<string, string> = {
  proposed: "Proposed",
  applied: "Applied",
  rejected: "Rejected",
  undone: "Undone",
  failed: "Failed",
  expired: "Expired",
};

const SOURCE_LABELS: Record<string, string> = {
  chat: "Chat",
  mcp: "MCP",
  api: "API",
};

const RISK_LABELS: Record<string, string> = {
  read: "Read",
  write: "Change",
  money: "Money",
};

function formatWhen(iso: string | null, timeZone: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-[360px] overflow-auto rounded-md border border-border bg-bg-subtle p-3 font-mono text-[12px] leading-relaxed text-text">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function AgentActionDetail({
  action,
  timezone,
}: {
  action: AgentActionDetailData;
  timezone: string;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState<"apply" | "reject" | "undo" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  async function run(kind: "apply" | "reject" | "undo") {
    setPending(kind);
    setError(null);
    setMessage(null);
    const result =
      kind === "apply"
        ? await applyAgentActionFromSettings(action.id)
        : kind === "reject"
          ? await rejectAgentActionFromSettings(action.id)
          : await undoAgentActionFromSettings(action.id);
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMessage(
      kind === "apply" ? "Applied." : kind === "reject" ? "Change rejected." : "Change undone.",
    );
    router.refresh();
  }

  return (
    <div className="max-w-[720px] space-y-5">
      <Link
        href="/settings/agent"
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        Agent access
      </Link>

      <div className="rounded-lg border border-border bg-bg p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
              {action.preview?.title ?? action.tool}
            </h2>
            <p className="mt-1 font-mono text-[12px] text-text-muted">{action.tool}</p>
          </div>
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
              action.status === "applied"
                ? "border-success/40 text-success"
                : action.status === "proposed"
                  ? "border-accent/40 text-accent-text"
                  : action.status === "failed"
                    ? "border-danger/40 text-danger"
                    : "border-border text-text-muted",
            )}
          >
            {STATUS_LABELS[action.status] ?? action.status}
          </span>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
          <div>
            <dt className="text-text-muted">Created</dt>
            <dd className="text-text">{formatWhen(action.createdAt, timezone)}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Applied</dt>
            <dd className="text-text">{formatWhen(action.appliedAt, timezone)}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Source</dt>
            <dd className="text-text">{SOURCE_LABELS[action.source] ?? action.source}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-text-muted">Token</dt>
            <dd className="break-all text-text">
              {action.tokenPrefix ? `${action.tokenPrefix}…` : "Browser session"}
            </dd>
          </div>
        </dl>

        {action.requestText ? (
          <p className="mt-4 break-words rounded-md border border-border bg-bg-subtle p-3 text-[13px] leading-relaxed text-text">
            <span className="block text-[11px] font-medium text-text-muted">Request</span>
            {action.requestText}
          </p>
        ) : null}

        {action.preview ? (
          <div className="mt-4">
            <p className="mb-1 text-[12px] font-medium text-text-muted">
              Preview · {RISK_LABELS[action.preview.risk] ?? action.preview.risk}
            </p>
            <ul className="space-y-1 rounded-md border border-border bg-bg-subtle p-3 text-[13px] leading-relaxed text-text">
              {action.preview.lines.map((line, index) => (
                <li key={index} className="break-words">
                  {line}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="mt-4 text-[13px] leading-snug text-danger">
            {error}
          </p>
        ) : null}
        {message ? (
          <p role="status" className="mt-4 text-[13px] leading-snug text-success">
            {message}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {action.status === "proposed" ? (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() => run("apply")}
                disabled={pending !== null}
              >
                <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {pending === "apply" ? "Applying…" : "Apply"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => run("reject")}
                disabled={pending !== null}
              >
                <Ban className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {pending === "reject" ? "Rejecting…" : "Reject"}
              </Button>
            </>
          ) : null}
          {action.status === "applied" && action.undoable ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => run("undo")}
              disabled={pending !== null}
            >
              <Undo2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {pending === "undo" ? "Undoing…" : "Undo"}
            </Button>
          ) : null}
          {action.status === "applied" && !action.undoable ? (
            <p className="text-[12px] text-text-muted">
              {action.tool === "log_workout"
                ? "Workouts can't be undone."
                : "Undo is only available for 24 hours after applying."}
            </p>
          ) : null}
        </div>
      </div>

      <div>
        <p className="mb-1 text-[12px] font-medium text-text-muted">Input</p>
        <JsonBlock value={action.input} />
      </div>

      {action.result ? (
        <div>
          <p className="mb-1 text-[12px] font-medium text-text-muted">Result</p>
          <JsonBlock value={action.result} />
        </div>
      ) : null}
    </div>
  );
}
