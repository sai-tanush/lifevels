export type SpendingView = "day" | "week" | "month";

export type SpendingLinkState = {
  view: SpendingView;
  date: string;
  /** "" = all accounts, "none" = no account, otherwise an account id. */
  account?: string;
  category?: string;
};

export const SPENDING_PATH = "/finance/spending";

export function spendingHref(state: SpendingLinkState): string {
  const params = new URLSearchParams();
  params.set("view", state.view);
  params.set("date", state.date);
  if (state.account) params.set("account", state.account);
  if (state.category) params.set("category", state.category);
  return `${SPENDING_PATH}?${params.toString()}`;
}
