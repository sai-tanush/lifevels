"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AGENT_SCOPES } from "@/lib/agent-scopes";
import { AGENT_AUTO_APPLY_MAX_CAP } from "@/lib/agent-auto-apply";
import {
  isVoiceEngine,
  isVoiceLanguage,
  isVoiceModelId,
  VOICE_ENGINES,
  VOICE_LANGUAGES,
  VOICE_MODEL_IDS,
  type VoiceSettings,
} from "@/lib/voice/models";
import {
  applyAgentAction,
  rejectAgentAction,
  undoAgentAction,
} from "@/server/agent/actions";
import { revalidateForTool } from "@/server/agent/revalidate";
import { createApiToken, revokeApiToken } from "@/server/system/api-tokens";
import { getCurrentUser } from "@/server/system/current-user";
import { friendlyValidationMessage } from "@/lib/validation-messages";

export type CreateAgentTokenResult =
  | {
      ok: true;
      token: string;
      row: {
        id: string;
        name: string;
        prefix: string;
        scopes: string[];
        autoApply: boolean;
        expiresAt: string | null;
      };
    }
  | { ok: false; error: string };

const createTokenSchema = z.object({
  name: z.string().trim().min(1, "Name the token.").max(60, "Keep the name under 60 characters."),
  scopes: z.array(z.enum(AGENT_SCOPES as unknown as [string, ...string[]])).min(1, "Choose at least one scope."),
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).nullable(),
  autoApply: z.boolean(),
});

export async function createAgentTokenAction(input: {
  name: string;
  scopes: string[];
  expiresInDays: number | null;
  autoApply: boolean;
}): Promise<CreateAgentTokenResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to create a token." };
  const parsed = createTokenSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the token details." }) };
  }
  try {
    const created = createApiToken({
      userId: user.id,
      name: parsed.data.name,
      scopes: parsed.data.scopes as string[],
      autoApply: parsed.data.autoApply,
      expiresInDays: parsed.data.expiresInDays as 30 | 90 | 365 | null,
    });
    revalidatePath("/settings/agent");
    return {
      ok: true,
      token: created.token,
      row: {
        id: created.row.id,
        name: created.row.name,
        prefix: created.row.prefix,
        scopes: created.row.scopesJson,
        autoApply: created.row.autoApply,
        expiresAt: created.row.expiresAt ? created.row.expiresAt.toISOString() : null,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not create the token.",
    };
  }
}

export async function revokeAgentTokenAction(
  tokenId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to revoke a token." };
  if (!tokenId) return { ok: false, error: "Missing token." };
  const revoked = revokeApiToken(user.id, tokenId);
  if (!revoked) {
    const { getApiToken } = await import("@/server/system/api-tokens");
    if (getApiToken(user.id, tokenId)) {
      revalidatePath("/settings/agent");
      return { ok: true };
    }
    return { ok: false, error: "That token no longer exists." };
  }
  revalidatePath("/settings/agent");
  return { ok: true };
}

function messageFor(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

function revalidateAgentPages() {
  revalidatePath("/settings/agent");
  revalidatePath("/settings/agent/actions/[id]", "page");
  revalidatePath("/settings");
}

export async function applyAgentActionFromSettings(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to apply this action." };
  if (!id) return { ok: false, error: "Missing action." };
  try {
    const applied = await applyAgentAction(id);
    revalidateForTool(applied.tool);
    revalidateAgentPages();
    return { ok: true };
  } catch (error) {
    revalidateAgentPages();
    return { ok: false, error: messageFor(error) };
  }
}

export async function rejectAgentActionFromSettings(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to reject this proposal." };
  if (!id) return { ok: false, error: "Missing action." };
  try {
    await rejectAgentAction(id);
    revalidateAgentPages();
    return { ok: true };
  } catch (error) {
    revalidateAgentPages();
    return { ok: false, error: messageFor(error) };
  }
}

export async function undoAgentActionFromSettings(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to undo this action." };
  if (!id) return { ok: false, error: "Missing action." };
  try {
    const undone = await undoAgentAction(id);
    revalidateForTool(undone.tool);
    revalidateAgentPages();
    return { ok: true };
  } catch (error) {
    revalidateAgentPages();
    return { ok: false, error: messageFor(error) };
  }
}

export type ModelSettingsResult = { ok: true } | { ok: false; error: string };

function safeRevalidateAgent() {
  try {
    revalidatePath("/settings/agent");
  } catch {
    // Unit tests call actions outside a Next request scope.
  }
}

const modelSettingsSchema = z.object({
  provider: z.enum(["anthropic", "openai", "gemini", "openai_compatible"]),
  model: z.string().trim().min(1, "Enter a model name.").max(120, "Keep the model name under 120 characters."),
  baseUrl: z.string().trim().max(500).optional().default(""),
  dailyCap: z.coerce.number().int().min(1).max(1000),
  enabled: z.boolean(),
  apiKey: z.string().max(500).optional().default(""),
  voiceLanguage: z.string().trim().max(35).optional().default(""),
});

export async function saveAgentModelSettingsAction(input: {
  provider: string;
  model: string;
  baseUrl?: string;
  dailyCap: number;
  enabled: boolean;
  apiKey?: string;
  voiceLanguage?: string;
}): Promise<ModelSettingsResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to save the model settings." };
  const parsed = modelSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the model settings." }) };
  }
  try {
    const { saveAgentModelSettings } = await import("@/server/agent/model-settings");
    await saveAgentModelSettings(parsed.data);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.message ? error.message : "Could not save the model settings.",
    };
  }
  safeRevalidateAgent();
  return { ok: true };
}

export async function removeAgentModelKeyAction(): Promise<ModelSettingsResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to remove the key." };
  try {
    const { removeAgentModelKey } = await import("@/server/agent/model-settings");
    await removeAgentModelKey();
  } catch {
    return { ok: false, error: "Could not remove the key. Try again." };
  }
  safeRevalidateAgent();
  return { ok: true };
}

export type TestModelResult = { ok: boolean; message: string };

export async function testAgentModelConnectionAction(): Promise<TestModelResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sign in again to test the model." };
  const [{ getAgentModelRuntime }, providers] = await Promise.all([
    import("@/server/agent/model-settings"),
    import("@/server/agent/providers"),
  ]);
  const runtime = await getAgentModelRuntime();
  if (!runtime) {
    return { ok: false, message: "Save a model, base URL and key first." };
  }
  try {
    const response = await providers.chatWithProvider(
      {
        system: "Reply with OK.",
        messages: [{ role: "user", content: "Reply with OK." }],
        tools: [],
        maxTokens: 16,
      },
      {
        provider: runtime.provider,
        apiKey: runtime.apiKey,
        model: runtime.model,
        baseUrl: runtime.baseUrl || undefined,
      },
    );
    if (typeof response.text === "string") return { ok: true, message: "Connected" };
    return { ok: false, message: "The provider sent an unexpected response." };
  } catch (error) {
    if (error instanceof providers.ProviderError) {
      return { ok: false, message: error.message };
    }
    if (error instanceof Error && error.name === "SsrfError") {
      return { ok: false, message: error.message };
    }
    return { ok: false, message: "Couldn't reach the provider." };
  }
}


const autoApplySchema = z.object({
  enabled: z.boolean(),
  tools: z.array(z.string().trim().max(60)).max(30),
  dailyCap: z.coerce.number().int().min(1).max(AGENT_AUTO_APPLY_MAX_CAP),
});

export async function saveAgentAutoApplySettingsAction(input: {
  enabled: boolean;
  tools: string[];
  dailyCap: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to save auto-apply settings." };
  const parsed = autoApplySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the auto-apply settings." }) };
  }
  try {
    const { saveAgentAutoApplySettings } = await import("@/server/agent/auto-apply");
    await saveAgentAutoApplySettings(parsed.data);
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Could not save the auto-apply settings.",
    };
  }
  safeRevalidateAgent();
  return { ok: true };
}

export async function setAgentAutoApplyEnabledAction(
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to update the agent." };
  if (typeof enabled !== "boolean") return { ok: false, error: "Choose whether the agent is paused." };
  try {
    const { setAgentAutoApplyEnabled } = await import("@/server/agent/auto-apply");
    await setAgentAutoApplyEnabled(enabled);
  } catch {
    return { ok: false, error: "Could not pause the agent. Try again." };
  }
  safeRevalidateAgent();
  return { ok: true };
}

const voiceSettingsSchema = z.object({
  engine: z.enum(VOICE_ENGINES as unknown as [string, ...string[]]),
  model: z.enum(VOICE_MODEL_IDS as unknown as [string, ...string[]]),
  language: z.enum(VOICE_LANGUAGES as unknown as [string, ...string[]]),
  autoSend: z.boolean(),
});

export async function saveVoiceSettingsAction(
  input: VoiceSettings,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again to save the voice settings." };
  const parsed = voiceSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the voice settings." }) };
  }
  if (
    !isVoiceEngine(parsed.data.engine) ||
    !isVoiceModelId(parsed.data.model) ||
    !isVoiceLanguage(parsed.data.language)
  ) {
    return { ok: false, error: "Check the voice settings." };
  }
  try {
    const { saveVoiceSettings } = await import("@/server/voice/settings");
    await saveVoiceSettings({
      engine: parsed.data.engine,
      model: parsed.data.model,
      language: parsed.data.language,
      autoSend: parsed.data.autoSend,
    });
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message ? error.message : "Could not save the voice settings.",
    };
  }
  safeRevalidateAgent();
  return { ok: true };
}
