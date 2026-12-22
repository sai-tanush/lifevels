import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  AgentSettings,
  type AgentActionSummary,
  type AgentTokenView,
} from "@/components/agent/agent-settings";
import { isAgentEnabled } from "@/lib/agent-enabled";
import { listAgentActions, listPendingAgentActions } from "@/server/agent/actions";
import { getAgentModelSettings } from "@/server/agent/model-settings";
import { getAgentAutoApplySettings } from "@/server/agent/auto-apply";
import { getVoiceSettings } from "@/server/voice/settings";
import { syncAlertSuggestions } from "@/server/agent/suggestions";
import { serializeAgentAction } from "@/server/agent/serialize";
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
  await syncAlertSuggestions({ now }).catch(() => undefined);
  const headerStore = await headers();
  const host = headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto")?.split(",")[0]?.trim() || "http";
  const appUrl =
    process.env.APP_URL?.trim().replace(/\/+$/, "") ||
    (host ? `${proto}://${host}` : "http://localhost:4120");
  const [{ timezone }, tokenRows, actionResult, modelSettings, autoApply, pending, voiceSettings] =
    await Promise.all([
      getAppSettings(),
      Promise.resolve(listApiTokens(user.id)),
      listAgentActions({ limit: 25, now }),
      getAgentModelSettings(),
      getAgentAutoApplySettings(),
      listPendingAgentActions({ limit: 30, now }),
      getVoiceSettings(),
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
      description="Model, tokens, changes and recent actions."
    >
      <AgentSettings
        tokens={tokens}
        actions={actions}
        timezone={timezone}
        nowIso={now.toISOString()}
        modelSettings={{
          ...modelSettings,
          autoApplyEnabled: autoApply.enabled,
          autoApplyTools: autoApply.tools,
          autoApplyDailyCap: autoApply.dailyCap,
          voiceEngine: voiceSettings.engine,
          voiceModel: voiceSettings.model,
          voiceInputLanguage: voiceSettings.language,
          voiceAutoSend: voiceSettings.autoSend,
        }}
        autoApplySettings={autoApply}
        voiceSettings={voiceSettings}
        pendingProposals={pending.filter((action) => !action.alertId).map(serializeAgentAction)}
        suggestedProposals={pending
          .filter((action) => Boolean(action.alertId))
          .map(serializeAgentAction)}
        appUrl={appUrl}
      />
    </SettingsFrame>
  );
}
