export type Last4Account = {
  id: string;
  name: string;
  type: string;
  last4?: string | null;
  archived?: boolean;
};

/** Maps the last 4 digits from an alert to an active account. */
export function findAccountByLast4<T extends Last4Account>(
  accounts: T[],
  hint: string | null | undefined,
): T | null {
  const digits = hint?.trim() ?? "";
  if (!/^\d{4}$/.test(digits)) return null;
  return accounts.find((account) => !account.archived && account.last4?.trim() === digits) ?? null;
}
