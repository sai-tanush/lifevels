import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  agentMessages,
  type AgentMessageMeta,
  type AgentMessageRole,
  type AgentMessageRow,
} from "@/server/db/schema";
import {
  getAgentActionRow,
  viewAgentAction,
  type AgentActionView,
} from "./actions";

export const AGENT_MESSAGE_LIMIT = 50;
export const AGENT_MESSAGE_RETENTION_DAYS = 30;
export const AGENT_CONVERSATION_HISTORY = 30;

export type AgentAsk = {
  question: string;
  options: string[];
  field?: string;
};

export type AgentConversationMessage = {
  id: string;
  role: AgentMessageRole;
  content: string;
  proposalIds: string[];
  meta: AgentMessageMeta | null;
  createdAt: string;
};

export type AgentConversationView = {
  conversationId: string;
  messages: AgentConversationMessage[];
  proposals: AgentActionView[];
};

export function isValidConversationId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,100}$/.test(value);
}

export async function appendAgentMessage(input: {
  conversationId: string;
  role: AgentMessageRole;
  content: string;
  proposalIds?: string[];
  meta?: AgentMessageMeta | null;
  now?: Date;
}): Promise<AgentMessageRow> {
  const db = await getDb();
  const [row] = await db
    .insert(agentMessages)
    .values({
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      proposalIdsJson: input.proposalIds ?? [],
      metaJson: input.meta ?? null,
      createdAt: input.now ?? new Date(),
    })
    .returning();
  if (!row) throw new Error("Could not save the message.");
  await trimConversation(input.conversationId);
  return row;
}

async function trimConversation(conversationId: string): Promise<void> {
  const db = await getDb();
  const rows = await db
    .select({ id: agentMessages.id })
    .from(agentMessages)
    .where(eq(agentMessages.conversationId, conversationId))
    .orderBy(desc(agentMessages.createdAt), desc(agentMessages.id));
  if (rows.length <= AGENT_MESSAGE_LIMIT) return;
  const stale = rows.slice(AGENT_MESSAGE_LIMIT).map((row) => row.id);
  if (stale.length === 0) return;
  await db.delete(agentMessages).where(inArray(agentMessages.id, stale));
}

export async function loadAgentMessages(
  conversationId: string,
  limit: number = AGENT_MESSAGE_LIMIT,
): Promise<AgentMessageRow[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(agentMessages)
    .where(eq(agentMessages.conversationId, conversationId))
    .orderBy(desc(agentMessages.createdAt), desc(agentMessages.id))
    .limit(limit);
  return rows.reverse();
}

function serializeMessage(row: AgentMessageRow): AgentConversationMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    proposalIds: Array.isArray(row.proposalIdsJson) ? row.proposalIdsJson : [],
    meta: row.metaJson ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getAgentConversation(
  conversationId: string,
  now: Date = new Date(),
): Promise<AgentConversationView> {
  const rows = await loadAgentMessages(conversationId);
  const messages = rows.map(serializeMessage);
  const proposalIds: string[] = [];
  for (const message of messages) {
    for (const id of message.proposalIds) {
      if (!proposalIds.includes(id)) proposalIds.push(id);
    }
  }
  const proposals: AgentActionView[] = [];
  for (const id of proposalIds) {
    const row = await getAgentActionRow(id);
    if (row) proposals.push(viewAgentAction(row, now));
  }
  return { conversationId, messages, proposals };
}

export async function clearAgentConversation(conversationId: string): Promise<void> {
  const db = await getDb();
  await db.delete(agentMessages).where(eq(agentMessages.conversationId, conversationId));
}

/** Daily job: forget chat messages older than 30 days. */
export async function cleanupAgentMessages(
  now: Date = new Date(),
): Promise<{ deleted: number }> {
  const db = await getDb();
  const cutoff = new Date(now.getTime() - AGENT_MESSAGE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const result = await db
    .delete(agentMessages)
    .where(and(lt(agentMessages.createdAt, cutoff)));
  return { deleted: Number(result.changes ?? 0) };
}
