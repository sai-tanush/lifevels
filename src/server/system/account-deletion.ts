import { closeUserDb } from "@/server/db/context";
import { displayNameFor, formatAuthTimestamp, queueAuthEmail } from "@/server/auth/email-notify";
import { deleteUserAccount, listUsersDueForDeletion } from "./users";

export type PurgeDueAccountsResult = {
  purged: number;
  skippedOwner: number;
  skippedMissing: number;
  failed: number;
};

/**
 * Permanently removes accounts whose 24-hour cooling-off has elapsed, using
 * the existing delete path and queueing the account_deleted email. The owner
 * keeps the existing rule: deleteUserAccount refuses while other users exist,
 * so a scheduled owner is skipped until it is the only account.
 */
export async function purgeDueAccountDeletions(
  now: Date = new Date(),
): Promise<PurgeDueAccountsResult> {
  const due = listUsersDueForDeletion(now);
  const result: PurgeDueAccountsResult = {
    purged: 0,
    skippedOwner: 0,
    skippedMissing: 0,
    failed: 0,
  };
  for (const user of due) {
    try {
      closeUserDb(user.id);
      const deleted = deleteUserAccount(user.id);
      if (!deleted.ok) {
        if (deleted.reason === "owner_has_other_users") result.skippedOwner += 1;
        else result.skippedMissing += 1;
        continue;
      }
      await queueAuthEmail({
        to: deleted.user.email,
        template: "account_deleted",
        variables: {
          name: displayNameFor(deleted.user),
          deletedAt: formatAuthTimestamp(now),
        },
        userId: deleted.user.id,
      });
      result.purged += 1;
    } catch (error) {
      result.failed += 1;
      console.error(
        `[account-purge] couldn't purge account:`,
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }
  return result;
}
