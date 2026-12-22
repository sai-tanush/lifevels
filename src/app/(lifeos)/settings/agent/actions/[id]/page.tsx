import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AgentActionDetail } from "@/components/agent/agent-action-detail";
import { isAgentEnabled } from "@/lib/agent-enabled";
import { getAgentAction } from "@/server/agent/actions";
import { AgentNotFoundError } from "@/server/agent/errors";
import { getAppSettings } from "@/server/settings";
import { getApiToken } from "@/server/system/api-tokens";
import { getCurrentUser } from "@/server/system/current-user";
import { SettingsFrame } from "../../../settings-frame";

export const metadata: Metadata = { title: "Agent action" };
export const dynamic = "force-dynamic";

export default async function AgentActionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isAgentEnabled()) notFound();
  const user = await getCurrentUser();
  if (!user) redirect("/api/auth/session-expired");
  const { id } = await params;

  let action;
  try {
    action = await getAgentAction(id);
  } catch (error) {
    if (error instanceof AgentNotFoundError) notFound();
    throw error;
  }
  const [{ timezone }, token] = await Promise.all([
    getAppSettings(),
    Promise.resolve(action.tokenId ? getApiToken(user.id, action.tokenId) : null),
  ]);

  return (
    <SettingsFrame
      active="agent"
      title="Agent action"
      description="What the agent asked for, and what happened."
    >
      <AgentActionDetail
        timezone={timezone}
        action={{
          id: action.id,
          source: action.source,
          tool: action.tool,
          risk: action.risk,
          status: action.status,
          requestText: action.requestText,
          input: action.input,
          preview: action.preview
            ? { title: action.preview.title, lines: action.preview.lines, risk: action.preview.risk }
            : null,
          result: action.result,
          createdAt: action.createdAt.toISOString(),
          appliedAt: action.appliedAt ? action.appliedAt.toISOString() : null,
          undoable: action.undoable,
          tokenPrefix: token?.prefix ?? null,
        }}
      />
    </SettingsFrame>
  );
}
