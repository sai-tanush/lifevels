"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, Bot, Check, ChevronDown, Clock, Plus, ShieldAlert, Undo2 } from "lucide-react";
import { CopyButton } from "@/components/lifeos/copy-button";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AGENT_AREA_LABELS,
  AGENT_AREAS,
  AGENT_SCOPES,
  AGENT_SCOPE_LABELS,
  type AgentArea,
} from "@/lib/agent-scopes";
import { cn } from "@/lib/utils";
import { AgentSection } from "./agent-section";
import { AutoApplySettings, type AutoApplySettingsView } from "./auto-apply-settings";
import { McpConnect } from "./mcp-connect";
import { ModelSettings } from "./model-settings";
import { PendingProposals } from "./pending-proposals";
import { VoiceSettings } from "./voice-settings";
import type { VoiceSettings as VoiceSettingsModel } from "@/lib/voice/models";
import type { AgentChatSettingsView, AgentProposalView } from "@/lib/agent-chat-types";
import {
  createAgentTokenAction,
  revokeAgentTokenAction,
  undoAgentActionFromSettings,
} from "@/app/(lifeos)/settings/agent/actions";

export type AgentTokenView = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  autoApply: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
  active: boolean;
};

export type AgentActionSummary = {
  id: string;
  source: string;
  tool: string;
  status: string;
  risk: string | null;
  createdAt: string;
  appliedAt: string | null;
  previewTitle: string | null;
  undoable: boolean;
};

const AGENT_SECTIONS = [
  { id: "agent-section-model", label: "Model" },
  { id: "agent-section-voice", label: "Voice" },
  { id: "agent-section-waiting", label: "Waiting for you" },
  { id: "agent-section-auto-apply", label: "Auto-apply" },
  { id: "agent-section-suggested", label: "Suggested from alerts" },
  { id: "agent-section-access", label: "Access tokens & MCP" },
  { id: "agent-section-recent", label: "Recent actions" },
] as const;

function AgentSectionNav() {
  return (
    <>
      <details
        data-testid="agent-section-nav-mobile"
        className="group rounded-lg border border-border bg-bg lg:hidden"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[13px] font-medium text-text [&::-webkit-details-marker]:hidden">
          On this page
          <ChevronDown
            className="h-4 w-4 shrink-0 text-text-muted transition-transform duration-150 ease-out group-open:rotate-180"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </summary>
        <nav aria-label="On this page" className="border-t border-border p-2">
          <ul className="grid gap-0.5">
            {AGENT_SECTIONS.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="flex min-h-11 items-center rounded-md px-2 text-[13px] text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </details>
      <nav
        aria-label="On this page"
        data-testid="agent-section-nav"
        className="sticky top-12 z-10 hidden rounded-lg border border-border bg-bg px-3 py-2 lg:block"
      >
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {AGENT_SECTIONS.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className="flex min-h-8 items-center text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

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

function formatWhen(iso: string | null, timeZone: string, fallback = "Never"): string {
  if (!iso) return fallback;
  try {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

function scopeSummary(scopes: string[]): string {
  const grouped = new Map<string, string[]>();
  for (const scope of scopes) {
    const [area, access] = scope.split(":") as [AgentArea, string];
    if (!area || !access) continue;
    const label = AGENT_AREA_LABELS[area] ?? area;
    const list = grouped.get(label) ?? [];
    list.push(access);
    grouped.set(label, list);
  }
  return [...grouped.entries()]
    .map(([area, accesses]) => `${area}: ${accesses.join(", ")}`)
    .join(" · ");
}

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "applied"
      ? "border-success/40 text-success"
      : status === "proposed"
        ? "border-accent/40 text-accent-text"
        : status === "failed"
          ? "border-danger/40 text-danger"
          : "border-border text-text-muted";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
        tone,
      )}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function CreateTokenSheet() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set<string>());
  const [expires, setExpires] = React.useState<"30" | "90" | "365" | "never">("90");
  const [autoApply, setAutoApply] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [createdToken, setCreatedToken] = React.useState<string | null>(null);
  const [createdName, setCreatedName] = React.useState("");

  function resetForm() {
    setName("");
    setSelected(new Set());
    setExpires("90");
    setAutoApply(false);
    setError(null);
    setCreatedToken(null);
    setCreatedName("");
    setPending(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next && createdToken) return;
    setOpen(next);
    if (!next) {
      resetForm();
      router.refresh();
    }
  }

  function toggleScope(scope: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(scope);
      else next.delete(scope);
      return next;
    });
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name the token.");
      return;
    }
    if (selected.size === 0) {
      setError("Choose at least one scope.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await createAgentTokenAction({
      name: name.trim(),
      scopes: [...selected],
      expiresInDays: expires === "never" ? null : Number(expires),
      autoApply,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCreatedToken(result.token);
    setCreatedName(result.row.name);
    router.refresh();
  }

  function finishSaved() {
    resetForm();
    setOpen(false);
    router.refresh();
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={handleOpenChange}
      dismissible={!createdToken}
      trigger={
        <Button type="button" size="sm">
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Create token
        </Button>
      }
      title={createdToken ? "Token created" : "Create agent token"}
      description={
        createdToken
          ? "Copy it now. You won't be able to see it again."
          : "Choose only what the agent needs."
      }
    >
      {createdToken ? (
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-text-muted">
            Token for <span className="font-medium text-text">{createdName}</span>. Store it
            somewhere private; Lifevels only keeps its hash.
          </p>
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-bg-subtle p-3">
            <code
              data-testid="agent-token-value"
              className="min-w-0 flex-1 break-all font-mono text-[12px] leading-relaxed text-text"
            >
              {createdToken}
            </code>
            <CopyButton value={createdToken} label="Copy token" copiedLabel="Copied" />
          </div>
          <p className="text-[12px] leading-relaxed text-text-muted">
            Send it as <code className="font-mono">Authorization: Bearer …</code> to{" "}
            <code className="font-mono">/api/v1</code>.
          </p>
          <div className="flex justify-end">
            <Button type="button" size="sm" onClick={finishSaved}>
              <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />I saved it
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="agent-token-name">Name</Label>
            <Input
              id="agent-token-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Claude desktop"
              maxLength={60}
              disabled={pending}
              required
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-[12px] font-medium text-text-muted">Scopes</legend>
            <div className="divide-y divide-border rounded-md border border-border bg-bg">
              {AGENT_AREAS.map((area) => (
                <div key={area} className="p-3">
                  <p className="mb-1 text-[13px] font-medium text-text">
                    {AGENT_AREA_LABELS[area]}
                  </p>
                  <div className="space-y-0.5">
                    {AGENT_SCOPES.filter((scope) => scope.startsWith(`${area}:`)).map((scope) => {
                      const label = AGENT_SCOPE_LABELS[scope];
                      const id = `agent-scope-${scope.replace(":", "-")}`;
                      return (
                        <label
                          key={scope}
                          htmlFor={id}
                          className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5 text-[13px] leading-snug text-text"
                        >
                          <input
                            id={id}
                            type="checkbox"
                            aria-label={`${AGENT_AREA_LABELS[area]} ${label.access.toLowerCase()}`}
                            checked={selected.has(scope)}
                            onChange={(event) => toggleScope(scope, event.target.checked)}
                            disabled={pending}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                          />
                          <span>
                            <span className="font-medium">{label.access}</span>
                            <span className="block text-[12px] text-text-muted">
                              {label.description}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor="agent-token-expiry">Expires</Label>
            <NativeSelect
              id="agent-token-expiry"
              value={expires}
              onChange={(event) => setExpires(event.target.value as "30" | "90" | "365" | "never")}
              disabled={pending}
            >
              <option value="30">In 30 days</option>
              <option value="90">In 90 days</option>
              <option value="365">In 365 days</option>
              <option value="never">Never</option>
            </NativeSelect>
          </div>

          <div className="rounded-md bg-bg-subtle p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-text">Auto-apply write tools</p>
                <p className="mt-0.5 text-[12px] leading-snug text-text-muted">
                  Off by default. When on, write tools run immediately without waiting for
                  confirmation.
                </p>
              </div>
              <Switch
                checked={autoApply}
                onCheckedChange={setAutoApply}
                ariaLabel="Auto-apply write tools"
                disabled={pending}
              />
            </div>
            {autoApply ? (
              <p
                role="alert"
                className="mt-2 flex items-start gap-1.5 text-[12px] leading-snug text-danger"
              >
                <ShieldAlert
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Auto-apply lets the agent change tasks, habits, journal and gym data on its own.
                Money tools still always wait for your approval.
              </p>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="text-[13px] leading-snug text-danger">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Creating…" : "Create token"}
            </Button>
          </div>
        </form>
      )}
    </ResponsiveSheet>
  );
}

function RevokeTokenButton({ token }: { token: AgentTokenView }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleRevoke() {
    setPending(true);
    setError(null);
    const result = await revokeAgentTokenAction(token.id);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Revoke ${token.name}`}
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
        >
          <Ban className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Revoke
        </Button>
      }
      title="Revoke this token?"
      description="Apps using it will stop working immediately. This can't be undone."
    >
      <div className="space-y-4">
        <p className="text-[13px] leading-relaxed text-text-muted">
          <span className="font-medium text-text">{token.name}</span> (
          <code className="font-mono">{token.prefix}…</code>) will be signed out of the API.
        </p>
        {error ? (
          <p role="alert" className="text-[13px] leading-snug text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={handleRevoke}
            disabled={pending}
          >
            {pending ? "Revoking…" : "Revoke token"}
          </Button>
        </div>
      </div>
    </ResponsiveSheet>
  );
}

function ActionUndoButton({ action }: { action: AgentActionSummary }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleUndo() {
    setPending(true);
    setError(null);
    const result = await undoAgentActionFromSettings(action.id);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleUndo}
        disabled={pending}
        aria-label={`Undo ${action.tool}`}
      >
        <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        {pending ? "Undoing…" : "Undo"}
      </Button>
      {error ? (
        <span role="alert" className="text-[11px] leading-snug text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export function AgentSettings({
  tokens,
  actions,
  timezone,
  nowIso,
  modelSettings,
  pendingProposals,
  suggestedProposals = [],
  autoApplySettings,
  voiceSettings,
  appUrl,
}: {
  tokens: AgentTokenView[];
  actions: AgentActionSummary[];
  timezone: string;
  nowIso: string;
  modelSettings: AgentChatSettingsView;
  voiceSettings: VoiceSettingsModel;
  pendingProposals: AgentProposalView[];
  suggestedProposals?: AgentProposalView[];
  autoApplySettings: AutoApplySettingsView;
  appUrl: string;
}) {
  const now = new Date(nowIso);

  return (
    <div className="max-w-[720px] space-y-3">
      <AgentSectionNav />

      <ModelSettings settings={modelSettings} />

      <VoiceSettings settings={voiceSettings} />

      <AgentSection
        id="agent-section-waiting"
        title="Waiting for you"
        description="Changes waiting for your confirmation. Nothing changes until you confirm."
      >
        {pendingProposals.length === 0 ? (
          <div data-testid="pending-empty" className="max-w-[640px] rounded-md bg-bg-subtle p-4">
            <p className="flex items-center gap-2 text-[13px] font-medium text-text">
              <Clock className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
              Nothing is waiting for you
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
              Changes from MCP clients, the API or chat appear here until you confirm or reject
              them.
            </p>
          </div>
        ) : (
          <div className="max-w-[720px]">
            <PendingProposals proposals={pendingProposals} />
          </div>
        )}
      </AgentSection>

      <AutoApplySettings settings={autoApplySettings} />

      <AgentSection
        id="agent-section-suggested"
        title="Suggested from your alerts"
        description="Changes built from bank alerts that parsed cleanly. Money rules still apply: confirm each one."
      >
        {suggestedProposals.length === 0 ? (
          <div data-testid="suggested-empty" className="max-w-[640px] rounded-md bg-bg-subtle p-4">
            <p className="flex items-center gap-2 text-[13px] font-medium text-text">
              <Clock className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
              No suggestions from alerts
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
              Clean bank alerts with a matched account appear here to confirm or reject.
            </p>
          </div>
        ) : (
          <div className="max-w-[720px]">
            <PendingProposals proposals={suggestedProposals} />
          </div>
        )}
      </AgentSection>

      <AgentSection
        id="agent-section-access"
        title="Access tokens & MCP"
        description="Create a token for an agent, or point an MCP client at your Lifevels tools. Nothing changes until you confirm."
        action={<CreateTokenSheet />}
      >
        <div className="space-y-5">
          {tokens.length === 0 ? (
            <div className="max-w-[640px] rounded-md bg-bg-subtle p-4">
              <p className="flex items-center gap-2 text-[13px] font-medium text-text">
                <Bot className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                No tokens yet
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                Create a token when you want an AI agent to use Lifevels through{" "}
                <code className="font-mono">/api/v1</code>. You can revoke it any time.
              </p>
            </div>
          ) : (
            <ul className="max-w-[720px] divide-y divide-border rounded-md border border-border bg-bg">
              {tokens.map((token) => {
                const expired =
                  !token.revokedAt &&
                  token.expiresAt !== null &&
                  new Date(token.expiresAt).getTime() <= now.getTime();
                const inactive = Boolean(token.revokedAt) || expired;
                return (
                  <li key={token.id} className="flex flex-wrap items-start gap-3 p-3 md:p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className="max-w-full truncate text-[14px] font-medium text-text"
                          title={token.name}
                        >
                          {token.name}
                        </p>
                        <code className="max-w-full break-all rounded bg-bg-muted px-1.5 py-0.5 font-mono text-[11px] text-text-muted">
                          {token.prefix}…
                        </code>
                        {token.autoApply ? (
                          <span className="rounded-full border border-danger/40 px-2 py-0.5 text-[11px] font-medium text-danger">
                            Auto-apply
                          </span>
                        ) : null}
                        {token.revokedAt ? (
                          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-text-muted">
                            Revoked
                          </span>
                        ) : expired ? (
                          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-text-muted">
                            Expired
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 break-words text-[12px] leading-relaxed text-text-muted">
                        {scopeSummary(token.scopes) || "No scopes"}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-muted">
                        <span>Last used: {formatWhen(token.lastUsedAt, timezone)}</span>
                        <span>
                          Expires:{" "}
                          {token.expiresAt ? formatWhen(token.expiresAt, timezone) : "Never"}
                        </span>
                      </p>
                    </div>
                    {!inactive ? <RevokeTokenButton token={token} /> : null}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="max-w-[720px] border-t border-border pt-5">
            <h3 className="text-[14px] font-semibold leading-snug text-text">
              Connect an MCP client
            </h3>
            <div className="mt-2">
              <McpConnect appUrl={appUrl} />
            </div>
          </div>
        </div>
      </AgentSection>

      <AgentSection
        id="agent-section-recent"
        title="Recent agent actions"
        description="Every tool call and change from the API, MCP and chat. Applied changes can be undone for 24 hours."
      >
        {actions.length === 0 ? (
          <div className="max-w-[640px] rounded-md bg-bg-subtle p-4">
            <p className="flex items-center gap-2 text-[13px] font-medium text-text">
              <Clock className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
              No agent actions yet
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
              Calls made with a token, MCP client or chat will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="relative hidden overflow-x-auto rounded-md border border-border bg-bg lg:block">
              <table className="w-full min-w-[560px] border-collapse text-start text-[13px]">
                <thead className="border-b border-border bg-bg-subtle text-[12px] text-text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Time
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Source
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Tool
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {actions.map((action) => (
                    <tr key={action.id} className="border-b border-border last:border-b-0">
                      <td className="whitespace-nowrap px-3 py-2.5 text-text-muted">
                        {formatWhen(action.createdAt, timezone)}
                      </td>
                      <td className="px-3 py-2.5 text-text">
                        {SOURCE_LABELS[action.source] ?? action.source}
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/settings/agent/actions/${action.id}`}
                          className="break-words font-medium text-text underline-offset-4 hover:underline"
                        >
                          {action.previewTitle ?? action.tool}
                        </Link>
                        <span className="block font-mono text-[11px] text-text-muted">
                          {action.tool}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={action.status} />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {action.undoable ? <ActionUndoButton action={action} /> : null}
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/settings/agent/actions/${action.id}`}>Details</Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-border rounded-md border border-border bg-bg lg:hidden">
              {actions.map((action) => (
                <li key={action.id} className="p-3 text-[13px]">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/settings/agent/actions/${action.id}`}
                      className="inline-flex min-h-11 min-w-0 items-center break-words py-1 font-medium text-text underline-offset-4 hover:underline"
                    >
                      {action.previewTitle ?? action.tool}
                    </Link>
                    <StatusBadge status={action.status} />
                  </div>
                  <p className="mt-1 break-words text-[12px] text-text-muted">
                    {formatWhen(action.createdAt, timezone)} ·{" "}
                    {SOURCE_LABELS[action.source] ?? action.source} ·{" "}
                    <span className="font-mono">{action.tool}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {action.undoable ? <ActionUndoButton action={action} /> : null}
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/settings/agent/actions/${action.id}`}>Details</Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </AgentSection>
    </div>
  );
}
