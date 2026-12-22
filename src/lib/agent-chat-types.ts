import type { AgentProviderId } from "./agent-models";
import type { VoiceEngine, VoiceLanguage, VoiceModelId } from "./voice/models";

export type AgentProposalPreview = {
  title: string;
  lines: string[];
  risk: "read" | "write" | "money";
  assumed?: string[];
  corrected?: string[];
};

export type AgentProposalView = {
  id: string;
  tool: string;
  risk: string | null;
  status: string;
  requestText: string | null;
  input: Record<string, unknown>;
  preview: AgentProposalPreview | null;
  result: Record<string, unknown> | null;
  createdAt: string;
  appliedAt: string | null;
  undoable: boolean;
  canUndo: boolean;
  autoApplied: boolean;
  alertId: string | null;
};

export type AgentAskView = {
  question: string;
  options?: string[];
  field?: string;
};

export type AgentMessageMetaView = {
  asks?: AgentAskView[];
  pending?: { request: string; missing: string[] };
};

export type AgentChatMessageView = {
  id: string;
  role: "user" | "assistant";
  content: string;
  proposalIds: string[];
  meta?: AgentMessageMetaView | null;
  createdAt: string;
};

export type AgentConversationSnapshot = {
  conversationId: string;
  messages: AgentChatMessageView[];
  proposals: AgentProposalView[];
};

export type AgentChatSettingsView = {
  provider: AgentProviderId;
  model: string;
  baseUrl: string;
  dailyCap: number;
  enabled: boolean;
  hasKey: boolean;
  keyLast4: string | null;
  voiceLanguage: string;
  voiceEngine: VoiceEngine;
  voiceModel: VoiceModelId;
  voiceInputLanguage: VoiceLanguage;
  voiceAutoSend: boolean;
  configured: boolean;
  autoApplyEnabled: boolean;
  autoApplyTools: string[];
  autoApplyDailyCap: number;
};

export type AgentChatState =
  | {
      ok: true;
      settings: AgentChatSettingsView;
      conversation: AgentConversationSnapshot;
      pendingProposals: AgentProposalView[];
      suggestedProposals: AgentProposalView[];
    }
  | { ok: false; error: string };

export type AgentActionResult =
  { ok: true; action: AgentProposalView } | { ok: false; error: string };

export type AgentApplyAllResult =
  | { ok: true; applied: string[]; errors: Array<{ id: string; error: string }> }
  | { ok: false; error: string };
