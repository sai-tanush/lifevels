import { sendNotification, setVapidDetails } from "web-push";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { pushSubscriptions } from "@/server/db/schema";

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type PushResult = {
  sent: number;
  failed: number;
  removed: number;
  skipped: boolean;
  reason?: string;
};

export function getVapidPublicKey(): string | null {
  const key = process.env.VAPID_PUBLIC_KEY?.trim();
  return key ? key : null;
}

export function isPushConfigured(): boolean {
  return Boolean(getVapidPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim());
}

export function getPushSetupStatus(): { configured: boolean; publicKey: string | null } {
  return { configured: isPushConfigured(), publicKey: getVapidPublicKey() };
}

function configureWebPush(): boolean {
  const publicKey = getVapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return false;
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:owner@localhost";
  try {
    setVapidDetails(subject, publicKey, privateKey);
    return true;
  } catch (error) {
    console.error("[push] Invalid VAPID configuration:", error);
    return false;
  }
}

export async function savePushSubscription(
  input: PushSubscriptionInput & { userAgent?: string | null },
): Promise<void> {
  const db = await getDb();
  const values = {
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    userAgent: input.userAgent ?? null,
  };
  await db
    .insert(pushSubscriptions)
    .values(values)
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { p256dh: values.p256dh, auth: values.auth, userAgent: values.userAgent, updatedAt: new Date() },
    });
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  const db = await getDb();
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

export async function countPushSubscriptions(): Promise<number> {
  const db = await getDb();
  const rows = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions);
  return rows.length;
}

export async function sendPush(
  title: string,
  body: string,
  url = "/dashboard",
): Promise<PushResult> {
  const db = await getDb();
  const result: PushResult = { sent: 0, failed: 0, removed: 0, skipped: false };
  if (!configureWebPush()) {
    return { ...result, skipped: true, reason: "VAPID keys are not configured" };
  }
  const subscriptions = await db.select().from(pushSubscriptions);
  if (subscriptions.length === 0) {
    return { ...result, skipped: true, reason: "No subscribed devices" };
  }

  const payload = JSON.stringify({ title, body, url });
  for (const row of subscriptions) {
    try {
      await sendNotification(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        payload,
        { TTL: 60 * 60 },
      );
      result.sent += 1;
    } catch (error) {
      const statusCode =
        typeof error === "object" && error !== null && "statusCode" in error
          ? Number((error as { statusCode?: number }).statusCode)
          : undefined;
      if (statusCode === 404 || statusCode === 410) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, row.endpoint));
        result.removed += 1;
      } else {
        result.failed += 1;
        console.error("[push] Delivery failed:", statusCode ?? error);
      }
    }
  }
  return result;
}
