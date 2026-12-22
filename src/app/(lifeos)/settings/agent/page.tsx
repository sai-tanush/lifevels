import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AgentSettings, type AgentActionSummary, type AgentTokenView } from "@/components/agent/agent-settings";
import { isAgentEnabled } from "@/lib/agent-enabled";
import { listAgentActions } from "@/server/agent/actions";
import { getAgentModelSettings } from "@/server/agent/model-settings";
import { getAppSettings } from "@/server/settings";
import { listApiTokens } from "@/server/system/api-tokens";
import { getCurrentUser } from "@/server/system/current-user";
import { SettingsFrame } from "../settings-frame";

export const metadata: Metadata = { title: "Agent" };
export const dynamic = "force-dynamic";

export default async function AgentSettingsPage() {
  if (!isAgentEnabled()) notFound();
  const user = await getCurrentUser();
  if (!user) redirect("/api/auth/session-expired");

  const now = new Date();
  const [{ timezone }, tokenRows, actionResult, modelSettings] = await Promise.all([
    getAppSettings(),
    Promise.resolve(listApiTokens(user.id)),
    listAgentActions({ limit: 25, now }),
    getAgentModelSettings(),
  ]);

  const tokens: AgentTokenView[] = tokenRows.map((row) => {
    const expiresAt = row.expiresAt ? row.expiresAt.toISOString() : null;
    const revokedAt = row.revokedAt ? row.revokedAt.toISOString() : null;
    const active =
      !revokedAt && (expiresAt === null || new Date(expiresAt).getTime() > now.getTime());
    return {
      id: row.id,
      name: row.name,
      prefix: row.prefix,
      scopes: row.scopesJson,
      autoApply: row.autoApply,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
      revokedAt,
      expiresAt,
      active,
    };
  });

  const actions: AgentActionSummary[] = actionResult.actions.map((action) => ({
    id: action.id,
    source: action.source,
    tool: action.tool,
    status: action.status,
    risk: action.risk,
    createdAt: action.createdAt.toISOString(),
    appliedAt: action.appliedAt ? action.appliedAt.toISOString() : null,
    previewTitle: action.preview?.title ?? null,
    undoable: action.undoable,
  }));

  return (
    <SettingsFrame
      active="agent"
      title="Agent access"
      description="Model, API tokens, proposals and recent agent actions."
    >
      <AgentSettings
        tokens={tokens}
        actions={actions}
        timezone={timezone}
        nowIso={now.toISOString()}
        modelSettings={modelSettings}
      />
    </SettingsFrame>
  );
}
