import { and, eq } from "drizzle-orm";
import { systemDb } from "@/server/system/client";
import { externalIdentities } from "@/server/system/schema";

export function findUserIdByExternalIdentity(
  provider: string,
  externalId: string,
): string | null {
  const row = systemDb
    .select({ userId: externalIdentities.userId })
    .from(externalIdentities)
    .where(
      and(
        eq(externalIdentities.provider, provider),
        eq(externalIdentities.externalId, externalId),
      ),
    )
    .get();
  return row?.userId ?? null;
}

export function saveExternalIdentity(input: {
  provider: string;
  externalId: string;
  userId: string;
}): void {
  systemDb
    .insert(externalIdentities)
    .values(input)
    .onConflictDoUpdate({
      target: [externalIdentities.provider, externalIdentities.externalId],
      set: { userId: input.userId },
    })
    .run();
}

export function deleteExternalIdentity(provider: string, externalId: string): void {
  systemDb
    .delete(externalIdentities)
    .where(
      and(
        eq(externalIdentities.provider, provider),
        eq(externalIdentities.externalId, externalId),
      ),
    )
    .run();
}

export function deleteExternalIdentitiesForUser(provider: string, userId: string): void {
  systemDb
    .delete(externalIdentities)
    .where(
      and(
        eq(externalIdentities.provider, provider),
        eq(externalIdentities.userId, userId),
      ),
    )
    .run();
}
