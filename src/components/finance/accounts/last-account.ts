export const LAST_ACCOUNT_STORAGE_KEY = "lifevels.finance.lastAccountId";

type ReadableStorage = { getItem(key: string): string | null };
type WritableStorage = {
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function readLastAccountId(storage: ReadableStorage | null | undefined): string | null {
  try {
    const value = storage?.getItem(LAST_ACCOUNT_STORAGE_KEY)?.trim();
    return value ? value : null;
  } catch {
    return null;
  }
}

export function writeLastAccountId(
  storage: WritableStorage | null | undefined,
  accountId: string | null,
): void {
  try {
    if (!storage) return;
    if (accountId) storage.setItem(LAST_ACCOUNT_STORAGE_KEY, accountId);
    else storage.removeItem(LAST_ACCOUNT_STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode, quota); the picker still works.
  }
}

export function pickInitialAccountId(
  accounts: Array<{ id: string }>,
  storedId: string | null,
): string | null {
  if (storedId && accounts.some((account) => account.id === storedId)) return storedId;
  return accounts[0]?.id ?? null;
}
