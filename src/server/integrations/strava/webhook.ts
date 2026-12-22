import crypto from "node:crypto";
import { z } from "zod";
import { openUserDb, runWithUserDb } from "@/server/db/context";
import {
  checkStravaAccessToken,
  fetchStravaActivity,
  getAuthorizedStrava,
  type FetchLike,
} from "./client";
import { STRAVA_PROVIDER } from "./config";
import { findUserIdByExternalIdentity } from "./identities";
import { deauthorizeStravaForUser, deleteStravaActivity, importStravaActivity } from "./service";
import { loadStravaTokens } from "./store";
import { getStoredStravaSubscriptionId } from "./system-settings";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/** Validates Strava's GET subscription challenge. Returns the challenge to echo back, or null. */
export function verifyWebhookChallenge(input: {
  mode: string | null;
  token: string | null;
  challenge: string | null;
  expectedToken: string | null | undefined;
}): string | null {
  if (!input.expectedToken) return null;
  if (input.mode !== "subscribe") return null;
  if (!input.token || !input.challenge) return null;
  if (!safeEqual(input.token, input.expectedToken)) return null;
  return input.challenge;
}

const webhookEventSchema = z
  .object({
    object_type: z.enum(["activity", "athlete"]),
    object_id: z.coerce.number().int().nonnegative(),
    aspect_type: z.enum(["create", "update", "delete"]),
    owner_id: z.coerce.number().int().nonnegative(),
    subscription_id: z.coerce.number().int().nonnegative(),
    updates: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export type StravaWebhookEvent = z.infer<typeof webhookEventSchema>;

export function parseStravaWebhookEvent(body: unknown): StravaWebhookEvent | null {
  const parsed = webhookEventSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

export function isDeauthorizationEvent(event: StravaWebhookEvent): boolean {
  if (event.object_type !== "athlete" || event.aspect_type !== "update") return false;
  const authorized = event.updates?.authorized;
  return authorized === false || authorized === "false";
}

export type StravaWebhookResult = {
  ok: boolean;
  handled: boolean;
  action: "ignored" | "deauthorized" | "created" | "updated" | "deleted" | "not_connected" | "error";
  message: string;
};

/**
 * Handles a verified Strava webhook event. The event body is only trusted for
 * owner_id (athlete id), object_id, object_type and aspect_type; the activity
 * itself is always fetched from Strava with the mapped user's own token.
 */
export async function handleStravaWebhookEvent(
  event: StravaWebhookEvent,
  options: { fetchImpl?: FetchLike } = {},
): Promise<StravaWebhookResult> {
  const storedSubscriptionId = getStoredStravaSubscriptionId();
  if (!storedSubscriptionId || !safeEqual(String(event.subscription_id), storedSubscriptionId)) {
    return { ok: true, handled: false, action: "ignored", message: "Unknown Strava subscription." };
  }

  const userId = findUserIdByExternalIdentity(STRAVA_PROVIDER, String(event.owner_id));
  if (!userId) {
    return { ok: true, handled: false, action: "ignored", message: "Unknown Strava athlete." };
  }
  let userDb: ReturnType<typeof openUserDb>;
  try {
    userDb = openUserDb(userId);
  } catch {
    return { ok: true, handled: false, action: "ignored", message: "User is unavailable." };
  }

  return runWithUserDb(userDb, async () => {
    if (isDeauthorizationEvent(event)) {
      const tokens = await loadStravaTokens();
      if (!tokens?.access_token) {
        return {
          ok: true,
          handled: false,
          action: "ignored",
          message: "Strava is not connected.",
        };
      }
      const status = await checkStravaAccessToken(tokens.access_token, options.fetchImpl);
      if (status !== "revoked") {
        return {
          ok: true,
          handled: false,
          action: "ignored",
          message: "Strava token is still active.",
        };
      }
      await deauthorizeStravaForUser(userId);
      return {
        ok: true,
        handled: true,
        action: "deauthorized",
        message: "Strava access revoked.",
      };
    }
    if (event.object_type !== "activity") {
      return { ok: true, handled: false, action: "ignored", message: "Ignored athlete event." };
    }
    const externalId = String(event.object_id);
    if (event.aspect_type === "delete") {
      const deleted = await deleteStravaActivity(externalId);
      return {
        ok: true,
        handled: deleted,
        action: deleted ? "deleted" : "ignored",
        message: deleted ? "Activity removed." : "Activity was not imported.",
      };
    }

    let tokens: Awaited<ReturnType<typeof getAuthorizedStrava>>;
    try {
      tokens = await getAuthorizedStrava(options.fetchImpl);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, handled: false, action: "error", message };
    }
    if (!tokens) {
      return {
        ok: true,
        handled: false,
        action: "not_connected",
        message: "Strava is not connected.",
      };
    }

    let activity: Awaited<ReturnType<typeof fetchStravaActivity>>;
    try {
      activity = await fetchStravaActivity(
        event.object_id,
        tokens.access_token,
        options.fetchImpl,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, handled: false, action: "error", message };
    }
    if (!activity) {
      return { ok: true, handled: false, action: "ignored", message: "Activity not found." };
    }

    try {
      const result = await importStravaActivity(activity);
      return {
        ok: true,
        handled: true,
        action: result.action === "created" ? "created" : "updated",
        message: `Activity ${result.action}.`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, handled: false, action: "error", message };
    }
  });
}
