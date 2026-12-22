"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AGENT_SCOPES } from "@/lib/agent-scopes";
import {
  applyAgentAction,
  rejectAgentAction,
  undoAgentAction,
} from "@/server/agent/actions";
import { revalidateForTool } from "@/server/agent/revalidate";
import { createApiToken, revokeApiToken } from "@/server/system/api-tokens";
import { getCurrentUser } from "@/server/system/current-user";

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
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the token details." };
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
