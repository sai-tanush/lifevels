"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { recordAdminAudit } from "@/server/admin/audit";
import { AdminNotFoundError, assertSuperAdminAction } from "@/server/admin/guard";
import { AGENT_KILL_SWITCH_KEY, setAgentKillSwitch } from "@/server/admin/agent/kill-switch";
import { requireRecentAuth } from "@/server/admin/recent-auth";

export type AgentKillSwitchState = {
  ok?: boolean;
  enabled?: boolean;
  error?: string;
  needsReauth?: boolean;
};

/** Flips the global assistant kill switch (super admin + recent auth + audit). */
export async function setAgentKillSwitchAction(
  _prev: AgentKillSwitchState | undefined,
  formData: FormData,
): Promise<AgentKillSwitchState> {
  let admin;
  try {
    admin = await assertSuperAdminAction();
  } catch (error) {
    if (error instanceof AdminNotFoundError) return { error: "Not found." };
    throw error;
  }
  const recentlyVerified = await requireRecentAuth(admin.id);
  if (!recentlyVerified) {
    return {
      error: "Confirm it's you in the last 10 minutes to change the kill switch.",
      needsReauth: true,
    };
  }
  const enabled = String(formData.get("enabled") ?? "") === "true";
  setAgentKillSwitch(enabled);

  const headerList = await headers();
  recordAdminAudit({
    actorId: admin.id,
    action: enabled ? "agent.kill_switch.enable" : "agent.kill_switch.disable",
    targetType: "system",
    targetId: AGENT_KILL_SWITCH_KEY,
    detail: { enabled },
    ip: clientIpFromHeaders(headerList),
  });

  revalidatePath("/admin/agent-logs");
  return { ok: true, enabled };
}
