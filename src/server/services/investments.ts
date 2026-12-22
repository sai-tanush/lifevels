import { and, asc, desc, eq, lte, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  finTransfers,
  invHoldings,
  invValuations,
  recurringTransactions,
  type InvHolding,
  type InvValuation,
} from "@/server/db/schema";
import { gainPct } from "@/lib/investments";
import { holdingValue, type HoldingFlow } from "@/lib/ledger";
import { todayISO, type ISODate } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type HoldingSummary = {
  holding: InvHolding;
  /** Net money put in: contributions minus withdrawals. */
  investedPaise: number;
  /** Latest valuation plus anything added or withdrawn after it; invested when never valued. */
  valuePaise: number;
  gainPaise: number;
  gainPct: number | null;
  lastValuation: InvValuation | null;
};

export type InvestmentTypeTotal = {
  type: string;
  investedPaise: number;
  valuePaise: number;
  count: number;
};

export type PortfolioSummary = {
  asOf: ISODate;
  holdings: HoldingSummary[];
  byType: InvestmentTypeTotal[];
  investedPaise: number;
  valuePaise: number;
  gainPaise: number;
  gainPct: number | null;
};

export type HoldingInput = {
  name: string;
  type: string;
  platform: string | null;
  startDate: ISODate | null;
  note: string | null;
};

async function todayInAppTz(): Promise<ISODate> {
  const { timezone } = await getAppSettings();
  return todayISO(timezone);
}

/* -------------------------------------------------------------------------- */
/* Reads                                                                      */
/* -------------------------------------------------------------------------- */

export async function listHoldings(
  options: { includeArchived?: boolean } = {},
): Promise<InvHolding[]> {
  const db = await getDb();
  return db
    .select()
    .from(invHoldings)
    .where(options.includeArchived ? undefined : eq(invHoldings.archived, false))
    .orderBy(asc(invHoldings.archived), asc(invHoldings.sortOrder), asc(invHoldings.name));
}

export async function getHolding(id: string): Promise<InvHolding | null> {
  const db = await getDb();
  const [row] = await db.select().from(invHoldings).where(eq(invHoldings.id, id)).limit(1);
  return row ?? null;
}

export async function listValuations(holdingId: string): Promise<InvValuation[]> {
  const db = await getDb();
  return db
    .select()
    .from(invValuations)
    .where(eq(invValuations.holdingId, holdingId))
    .orderBy(desc(invValuations.date));
}

async function loadHoldingFlows(asOf: ISODate): Promise<Map<string, HoldingFlow[]>> {
  const db = await getDb();
  const rows = await db
    .select({
      date: finTransfers.date,
      amountPaise: finTransfers.amountPaise,
      createdAt: finTransfers.createdAt,
      toHoldingId: finTransfers.toHoldingId,
      fromHoldingId: finTransfers.fromHoldingId,
    })
    .from(finTransfers)
    .where(
      and(
        lte(finTransfers.date, asOf),
        sql`(${finTransfers.toHoldingId} is not null or ${finTransfers.fromHoldingId} is not null)`,
      ),
    );
  const byHolding = new Map<string, HoldingFlow[]>();
  const push = (id: string, flow: HoldingFlow) => {
    const list = byHolding.get(id) ?? [];
    list.push(flow);
    byHolding.set(id, list);
  };
  for (const row of rows) {
    const recordedAt = row.createdAt.getTime();
    if (row.toHoldingId)
      push(row.toHoldingId, { date: row.date, deltaPaise: row.amountPaise, recordedAt });
    if (row.fromHoldingId)
      push(row.fromHoldingId, { date: row.date, deltaPaise: -row.amountPaise, recordedAt });
  }
  return byHolding;
}

export async function getPortfolio(
  options: { asOf?: ISODate; includeArchived?: boolean } = {},
): Promise<PortfolioSummary> {
  const db = await getDb();
  const asOf = options.asOf ?? (await todayInAppTz());
  const [holdings, flows, valuations] = await Promise.all([
    listHoldings({ includeArchived: options.includeArchived }),
    loadHoldingFlows(asOf),
    db.select().from(invValuations).where(lte(invValuations.date, asOf)),
  ]);
  const valuationsByHolding = new Map<string, InvValuation[]>();
  for (const v of valuations) {
    const list = valuationsByHolding.get(v.holdingId) ?? [];
    list.push(v);
    valuationsByHolding.set(v.holdingId, list);
  }

  const summaries: HoldingSummary[] = holdings.map((holding) => {
    const own = valuationsByHolding.get(holding.id) ?? [];
    const points = own.map((v) => ({ ...v, recordedAt: v.createdAt.getTime() }));
    const result = holdingValue(flows.get(holding.id) ?? [], points, asOf);
    const lastValuation = own.find((v) => v.date === result.lastValuationDate) ?? null;
    return {
      holding,
      investedPaise: result.investedPaise,
      valuePaise: result.valuePaise,
      gainPaise: result.valuePaise - result.investedPaise,
      gainPct: gainPct(result.investedPaise, result.valuePaise),
      lastValuation,
    };
  });

  const typeMap = new Map<string, InvestmentTypeTotal>();
  for (const s of summaries) {
    const entry = typeMap.get(s.holding.type) ?? {
      type: s.holding.type,
      investedPaise: 0,
      valuePaise: 0,
      count: 0,
    };
    entry.investedPaise += s.investedPaise;
    entry.valuePaise += s.valuePaise;
    entry.count += 1;
    typeMap.set(s.holding.type, entry);
  }

  const investedPaise = summaries.reduce((sum, s) => sum + s.investedPaise, 0);
  const valuePaise = summaries.reduce((sum, s) => sum + s.valuePaise, 0);
  return {
    asOf,
    holdings: summaries,
    byType: [...typeMap.values()].sort((a, b) => b.valuePaise - a.valuePaise),
    investedPaise,
    valuePaise,
    gainPaise: valuePaise - investedPaise,
    gainPct: gainPct(investedPaise, valuePaise),
  };
}

/* -------------------------------------------------------------------------- */
/* Writes                                                                     */
/* -------------------------------------------------------------------------- */

export async function createHolding(input: HoldingInput): Promise<InvHolding> {
  const db = await getDb();
  const [last] = await db
    .select({ sortOrder: invHoldings.sortOrder })
    .from(invHoldings)
    .orderBy(desc(invHoldings.sortOrder))
    .limit(1);
  const [row] = await db
    .insert(invHoldings)
    .values({ ...input, name: input.name.trim(), sortOrder: (last?.sortOrder ?? 0) + 1 })
    .returning();
  return row;
}

export async function updateHolding(id: string, input: HoldingInput): Promise<InvHolding | null> {
  const db = await getDb();
  const [row] = await db
    .update(invHoldings)
    .set({ ...input, name: input.name.trim(), updatedAt: new Date() })
    .where(eq(invHoldings.id, id))
    .returning();
  return row ?? null;
}

export async function setHoldingArchived(id: string, archived: boolean): Promise<void> {
  const db = await getDb();
  await db
    .update(invHoldings)
    .set({ archived, updatedAt: new Date() })
    .where(eq(invHoldings.id, id));
}

/** Deletes a holding with its valuations and transfers; SIP rules stop pointing at it. */
export async function deleteHolding(id: string): Promise<void> {
  const db = await getDb();
  db.transaction((tx) => {
    tx.update(recurringTransactions)
      .set({ holdingId: null })
      .where(eq(recurringTransactions.holdingId, id))
      .run();
    tx.delete(invHoldings).where(eq(invHoldings.id, id)).run();
  });
}

/** Records the value on a date; a second entry on the same date replaces the first. */
export async function upsertValuation(
  holdingId: string,
  date: ISODate,
  valuePaise: number,
  note: string | null = null,
): Promise<void> {
  const db = await getDb();
  await db
    .insert(invValuations)
    .values({ holdingId, date, valuePaise, note, createdAt: new Date() })
    .onConflictDoUpdate({
      target: [invValuations.holdingId, invValuations.date],
      // Re-recording a value resets which same-day money it already includes.
      set: { valuePaise, note, createdAt: new Date() },
    });
}

export async function deleteValuation(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(invValuations).where(eq(invValuations.id, id));
}
