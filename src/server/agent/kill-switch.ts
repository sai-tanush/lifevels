import { eq } from "drizzle-orm";
import {
  AGENT_DISABLED_MESSAGE,
  AGENT_KILL_SWITCH_KEY,
  parseKillSwitchValue,
} from "@/lib/agent-kill-switch";
import { systemDb } from "@/server/system/client";
import { systemSettings } from "@/server/system/schema";

export { AGENT_DISABLED_MESSAGE };

/**
 * True when the owner has flipped the global assistant kill switch.
 * Fails open (returns false) if the system database cannot be read so a
 * broken settings read never takes the assistant down on its own.
 */
export function isAgentDisabled(): boolean {
  try {
    const row = systemDb
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, AGENT_KILL_SWITCH_KEY))
      .get();
    return parseKillSwitchValue(row?.value);
  } catch {
    return false;
  }
}
