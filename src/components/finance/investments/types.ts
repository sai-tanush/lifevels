export type InvestmentActionResult<T = undefined> =
  | ({ ok: true; message?: string } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string };

export type HoldingItem = {
  id: string;
  name: string;
  type: string;
  platform: string | null;
  startDate: string | null;
  note: string | null;
  archived: boolean;
  investedPaise: number;
  valuePaise: number;
  gainPaise: number;
  gainPct: number | null;
  lastValuationDate: string | null;
};

export type HoldingTypeTotal = {
  type: string;
  label: string;
  valuePaise: number;
  investedPaise: number;
  count: number;
};

export type AccountOption = {
  id: string;
  name: string;
  type: string;
};

export type PocketOption = {
  id: string;
  accountId: string;
  name: string;
  ownership: "mine" | "others";
};

export type ValuationItem = {
  id: string;
  date: string;
  valuePaise: number;
  note: string | null;
};

export type HoldingTransferItem = {
  id: string;
  date: string;
  amountPaise: number;
  fromAccountId: string | null;
  fromAccountName: string | null;
  fromPocketId: string | null;
  fromPocketName: string | null;
  fromHoldingId: string | null;
  toAccountId: string | null;
  toAccountName: string | null;
  toPocketId: string | null;
  toPocketName: string | null;
  toHoldingId: string | null;
  note: string | null;
  recurringId: string | null;
};
