import type { FinAccount, FinPocket, InvValuation } from "@/server/db/schema";
import type { ISODate } from "./dates";

/*
 * Pure money maths for accounts, pockets, transfers, investments and net
 * worth. No database access here, so it is safe to unit test directly.
 */

export class LedgerError extends Error {}

export type PocketBalance = {
  pocket: FinPocket;
  balancePaise: number;
};

export type AccountBalance = {
  account: FinAccount;
  /** Everything in the account, including money held for others. */
  balancePaise: number;
  pockets: PocketBalance[];
  /** Part of the balance no pocket claims. Negative means pockets exceed the balance. */
  unassignedPaise: number;
  /** Sum of pockets owned by others. */
  othersPaise: number;
  /** balance − others: what is really yours. */
  minePaise: number;
  /** Positive amount owed when the balance is below zero (credit cards). */
  liabilityPaise: number;
};

/** A signed change to an account (and optionally one of its pockets). */
export type AccountFlow = {
  accountId: string;
  pocketId: string | null;
  deltaPaise: number;
};

export type TransferInput = {
  date: ISODate;
  amountPaise: number;
  fromAccountId: string | null;
  fromPocketId: string | null;
  fromHoldingId: string | null;
  toAccountId: string | null;
  toPocketId: string | null;
  toHoldingId: string | null;
  note: string | null;
};

/** A dated, signed change to a holding's invested amount. */
export type HoldingFlow = {
  date: ISODate;
  deltaPaise: number;
  /** When it was recorded; orders same-day money against a same-day valuation. */
  recordedAt?: number;
};

type ValuationPoint = Pick<InvValuation, "date" | "valuePaise"> & { recordedAt?: number };

export type NetWorth = {
  asOf: ISODate;
  /** Positive balances across accounts, including money held for others. */
  inAccountsPaise: number;
  /** Money in pockets owned by others; not part of net worth. */
  heldForOthersPaise: number;
  /** Current value of all investments. */
  investmentsPaise: number;
  /** Amount invested (cost) across all investments. */
  investedPaise: number;
  /** Amounts owed on accounts below zero (credit cards). */
  liabilitiesPaise: number;
  /** inAccounts − heldForOthers + investments − liabilities. */
  netWorthPaise: number;
};

/* -------------------------------------------------------------------------- */
/* Pure balance maths                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Folds signed flows into per-account balances. Pockets start at their
 * opening amount (set aside from the account, so the account total is
 * unchanged) and move with flows tagged with their id.
 */
export function computeAccountBalances(
  accounts: FinAccount[],
  pockets: FinPocket[],
  flows: AccountFlow[],
): AccountBalance[] {
  const balance = new Map<string, number>();
  const pocketBalance = new Map<string, number>();
  for (const account of accounts) balance.set(account.id, account.openingBalancePaise);
  for (const pocket of pockets) pocketBalance.set(pocket.id, pocket.openingPaise);

  const pocketAccount = new Map(pockets.map((p) => [p.id, p.accountId]));
  for (const flow of flows) {
    if (!balance.has(flow.accountId)) continue;
    balance.set(flow.accountId, (balance.get(flow.accountId) ?? 0) + flow.deltaPaise);
    if (flow.pocketId && pocketAccount.get(flow.pocketId) === flow.accountId) {
      pocketBalance.set(flow.pocketId, (pocketBalance.get(flow.pocketId) ?? 0) + flow.deltaPaise);
    }
  }

  return accounts.map((account) => {
    const balancePaise = balance.get(account.id) ?? 0;
    const own = pockets
      .filter((p) => p.accountId === account.id)
      .map((pocket) => ({ pocket, balancePaise: pocketBalance.get(pocket.id) ?? 0 }));
    const pocketTotal = own.reduce((sum, p) => sum + p.balancePaise, 0);
    const othersPaise = own
      .filter((p) => p.pocket.ownership === "others")
      .reduce((sum, p) => sum + p.balancePaise, 0);
    return {
      account,
      balancePaise,
      pockets: own,
      unassignedPaise: balancePaise - pocketTotal,
      othersPaise,
      minePaise: balancePaise - othersPaise,
      liabilityPaise: balancePaise < 0 ? -balancePaise : 0,
    };
  });
}

/** Rejects transfers that are empty, circular or point at a pocket outside its account. */
export function validateTransferShape(
  input: TransferInput,
  pocketAccountById: Map<string, string>,
): void {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new LedgerError("Amount must be more than zero.");
  }
  if (input.fromAccountId && input.fromHoldingId) {
    throw new LedgerError("Choose one source.");
  }
  if (input.toAccountId && input.toHoldingId) {
    throw new LedgerError("Choose one destination.");
  }
  const hasFrom = Boolean(input.fromAccountId || input.fromHoldingId);
  const hasTo = Boolean(input.toAccountId || input.toHoldingId);
  if (!hasFrom && !hasTo) throw new LedgerError("Choose where the money moves from or to.");
  if (!hasTo) throw new LedgerError("Choose where the money goes.");

  for (const [pocketId, accountId] of [
    [input.fromPocketId, input.fromAccountId],
    [input.toPocketId, input.toAccountId],
  ] as const) {
    if (!pocketId) continue;
    if (!accountId || pocketAccountById.get(pocketId) !== accountId) {
      throw new LedgerError("That part belongs to a different account.");
    }
  }

  const sameAccount =
    input.fromAccountId &&
    input.fromAccountId === input.toAccountId &&
    (input.fromPocketId ?? null) === (input.toPocketId ?? null);
  const sameHolding = input.fromHoldingId && input.fromHoldingId === input.toHoldingId;
  if (sameAccount || sameHolding) throw new LedgerError("Source and destination are the same.");
}

/* -------------------------------------------------------------------------- */
/* Pure maths                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Value of one holding as of a date. A valuation is a snapshot; money added
 * or withdrawn after that snapshot moves the value one-for-one until the
 * next valuation, so monthly SIPs show up without re-entering the value.
 */
export function holdingValue(
  flows: HoldingFlow[],
  valuations: ValuationPoint[],
  asOf: ISODate,
): { investedPaise: number; valuePaise: number; lastValuationDate: ISODate | null } {
  const upTo = flows.filter((f) => f.date <= asOf);
  const investedPaise = upTo.reduce((sum, f) => sum + f.deltaPaise, 0);
  const latest = valuations
    .filter((v) => v.date <= asOf)
    .reduce<ValuationPoint | null>((best, v) => (!best || v.date > best.date ? v : best), null);
  if (!latest) return { investedPaise, valuePaise: investedPaise, lastValuationDate: null };
  // Money on the valuation's own day counts only if it was recorded after the value was.
  const isAfter = (f: HoldingFlow) =>
    f.date > latest.date ||
    (f.date === latest.date &&
      f.recordedAt !== undefined &&
      latest.recordedAt !== undefined &&
      f.recordedAt > latest.recordedAt);
  const after = upTo.filter(isAfter).reduce((sum, f) => sum + f.deltaPaise, 0);
  return { investedPaise, valuePaise: latest.valuePaise + after, lastValuationDate: latest.date };
}

/** Pure: combines account balances and portfolio value into net worth. */
export function computeNetWorth(
  asOf: ISODate,
  balances: Pick<AccountBalance, "balancePaise" | "othersPaise">[],
  portfolio: { valuePaise: number; investedPaise: number },
): NetWorth {
  let inAccountsPaise = 0;
  let liabilitiesPaise = 0;
  let heldForOthersPaise = 0;
  for (const row of balances) {
    if (row.balancePaise >= 0) inAccountsPaise += row.balancePaise;
    else liabilitiesPaise += -row.balancePaise;
    heldForOthersPaise += row.othersPaise;
  }
  return {
    asOf,
    inAccountsPaise,
    heldForOthersPaise,
    investmentsPaise: portfolio.valuePaise,
    investedPaise: portfolio.investedPaise,
    liabilitiesPaise,
    netWorthPaise: inAccountsPaise - heldForOthersPaise + portfolio.valuePaise - liabilitiesPaise,
  };
}
