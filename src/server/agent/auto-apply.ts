import { and, count, eq, gte, lt } from "drizzle-orm";
import { userAgentAutoApplyOffKey } from "@/server/admin/users/keys";
import { getCurrentUserId, getDb } from "@/server/db/context";
import { systemDb } from "@/server/system/client";
import { systemSettings } from "@/server/system/schema";
import { agentActions, settings } from "@/server/db/schema";
import {
  AGENT_AUTO_APPLY_DEFAULT_CAP,
  AGENT_AUTO_APPLY_KEYS,
  AGENT_AUTO_APPLY_MAX_CAP,
  AGENT_AUTO_APPLY_TOOL_NAMES,
  isAgentAutoApplyToolName,
  isMoneyToolName,
  type AgentAutoApplyToolName,
} from "@/lib/agent-auto-apply";
import { addDays } from "@/lib/dates";
import { zonedDateTimeToUtc } from "@/server/jobs/schedule";

export type AgentAutoApplySettings = {
  enabled: boolean;
  tools: AgentAutoApplyToolName[];
  dailyCap: number;
};

function parseTools(raw: string | undefined): AgentAutoApplyToolName[] {
  if (raw === undefined) return [...AGENT_AUTO_APPLY_TOOL_NAMES];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const tools: AgentAutoApplyToolName[] = [];
    for (const item of parsed) {
      if (typeof item !== "string" || seen.has(item)) continue;
      if (!isAgentAutoApplyToolName(item)) continue;
      seen.add(item);
      tools.push(item);
    }
    return tools;
  } catch {
    return [];
  }
}

function parseDailyCap(raw: string | undefined): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) return AGENT_AUTO_APPLY_DEFAULT_CAP;
  return Math.min(AGENT_AUTO_APPLY_MAX_CAP, parsed);
}

async function isAdminAutoApplyOff(): Promise<boolean> {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return false;
    const row = systemDb
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, userAgentAutoApplyOffKey(userId)))
      .get();
    return row?.value === "true" || row?.value === "1";
  } catch {
    return false;
  }
}

async function readSettingsMap(): Promise<Map<string, string>> {
  const db = await getDb();
  const rows = await db.select().from(settings);
  return new Map(rows.map((row) => [row.key, row.value]));
}

export async function getAgentAutoApplySettings(): Promise<AgentAutoApplySettings> {
  const map = await readSettingsMap();
  const adminOff = await isAdminAutoApplyOff();
  return {
    enabled: !adminOff && map.get(AGENT_AUTO_APPLY_KEYS.enabled) === "true",
    tools: parseTools(map.get(AGENT_AUTO_APPLY_KEYS.tools)),
    dailyCap: parseDailyCap(map.get(AGENT_AUTO_APPLY_KEYS.dailyCap)),
  };
}

async function upsert(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

export type SaveAgentAutoApplyInput = {
  enabled: boolean;
  tools: readonly string[];
  dailyCap: number;
};

/**
 * Saves the auto-apply controls. Any tool outside the simple-change allowlist
 * (including money tools) is rejected; the read path filters again anyway.
 */
export async function saveAgentAutoApplySettings(input: SaveAgentAutoApplyInput): Promise<void> {
  if (typeof input.enabled !== "boolean") throw new Error("Choose whether to auto-apply.");
  const tools: AgentAutoApplyToolName[] = [];
  for (const raw of input.tools) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const name = raw.trim();
    if (isMoneyToolName(name)) {
      throw new Error("Money tools always ask first and can't be auto-applied.");
    }
    if (!isAgentAutoApplyToolName(name)) {
      throw new Error("That tool can't be auto-applied.");
    }
    if (!tools.includes(name)) tools.push(name);
  }
  const dailyCap = Number(input.dailyCap);
  if (!Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > AGENT_AUTO_APPLY_MAX_CAP) {
    throw new Error(`Set the daily auto-apply cap between 1 and ${AGENT_AUTO_APPLY_MAX_CAP}.`);
  }
  await upsert(AGENT_AUTO_APPLY_KEYS.enabled, input.enabled ? "true" : "false");
  await upsert(AGENT_AUTO_APPLY_KEYS.tools, JSON.stringify(tools));
  await upsert(AGENT_AUTO_APPLY_KEYS.dailyCap, String(dailyCap));
}

/** Lets the panel header pause switch turn auto-apply off (or back on) instantly. */
export async function setAgentAutoApplyEnabled(enabled: boolean): Promise<void> {
  await upsert(AGENT_AUTO_APPLY_KEYS.enabled, enabled ? "true" : "false");
}

/** Whether an in-app chat tool call should run without a proposal right now. */
export async function shouldAutoApplyInApp(toolName: string): Promise<boolean> {
  if (!isAgentAutoApplyToolName(toolName)) return false;
  const settingsView = await getAgentAutoApplySettings();
  return settingsView.enabled && settingsView.tools.includes(toolName);
}

/** Auto-applied actions recorded today in the user's local timezone. */
export async function countAutoAppliesToday(context: {
  today: string;
  timezone: string;
}): Promise<number> {
  const db = await getDb();
  const start = zonedDateTimeToUtc(context.today, { hour: 0, minute: 0 }, context.timezone);
  const end = zonedDateTimeToUtc(addDays(context.today, 1), { hour: 0, minute: 0 }, context.timezone);
  const [row] = await db
    .select({ value: count() })
    .from(agentActions)
    .where(
      and(
        eq(agentActions.autoApplied, true),
        gte(agentActions.createdAt, start),
        lt(agentActions.createdAt, end),
      ),
    );
  return Number(row?.value ?? 0);
}

/** True when today's auto-apply budget is used up; callers fall back to proposals. */
export async function autoApplyCapReached(context: {
  today: string;
  timezone: string;
}): Promise<boolean> {
  const settingsView = await getAgentAutoApplySettings();
  const used = await countAutoAppliesToday(context);
  return used >= settingsView.dailyCap;
}
