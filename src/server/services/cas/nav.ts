import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, like } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { invHoldings, invValuations, settings } from "@/server/db/schema";
import { parseCasDate } from "./parse";

export const DEFAULT_AMFI_NAV_URL = "https://www.amfiindia.com/spages/NAVAll.txt";
export const MF_NAV_REFRESH_SETTING = "mf_nav_refresh_enabled";
export const CAS_UNITS_PREFIX = "cas.units.";

export function casUnitsKey(holdingId: string): string {
  return `${CAS_UNITS_PREFIX}${holdingId}`;
}

export type AmfiNav = {
  code: string;
  name: string;
  nav: number;
  /** ISO date on the NAV row. */
  date: string;
};

function parseAmfiNumber(raw: string): number | null {
  const value = raw.trim().replace(/,/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

/** Parses AMFI's semicolon-separated NAVAll.txt, keeping the latest row per scheme code. */
export function parseAmfiNav(text: string): Map<string, AmfiNav> {
  const navs = new Map<string, AmfiNav>();
  for (const rawLine of text.replace(/\r/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line || !line.includes(";")) continue;
    const parts = line.split(";").map((part) => part.trim());
    if (parts.length < 6) continue;
    const code = parts[0];
    if (!/^\d{4,8}$/.test(code)) continue;
    const nav = parseAmfiNumber(parts[4]);
    const date = parseCasDate(parts[5]);
    if (nav == null || !date) continue;
    const existing = navs.get(code);
    if (!existing || date >= existing.date) {
      navs.set(code, { code, name: parts[3] ?? "", nav, date });
    }
  }
  return navs;
}

function isEnabledValue(value: string | undefined): boolean {
  return value === "1" || value === "true";
}

export async function isNavRefreshEnabled(): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, MF_NAV_REFRESH_SETTING))
    .limit(1);
  return isEnabledValue(row?.value);
}

export async function setNavRefreshEnabled(enabled: boolean): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key: MF_NAV_REFRESH_SETTING, value: enabled ? "1" : "0", updatedAt: new Date() })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: enabled ? "1" : "0", updatedAt: new Date() },
    });
}

export type NavRefreshResult = {
  enabled: boolean;
  updated: number;
  skipped: number;
  message: string;
};

/**
 * Optional daily refresh: reads AMFI's public NAV file and values holdings
 * that have an AMFI code using the units saved from their CAS statement.
 * Does nothing (and does not fetch) unless the user turned it on.
 */
export async function refreshMutualFundNavs(
  options: { fetchImpl?: typeof fetch; url?: string } = {},
): Promise<NavRefreshResult> {
  const db = await getDb();
  if (!(await isNavRefreshEnabled())) {
    return { enabled: false, updated: 0, skipped: 0, message: "NAV refresh is off" };
  }

  const holdingRows = await db
    .select({ id: invHoldings.id, amfiCode: invHoldings.amfiCode })
    .from(invHoldings)
    .where(and(eq(invHoldings.archived, false), isNotNull(invHoldings.amfiCode)));
  const coded = holdingRows.filter(
    (row): row is { id: string; amfiCode: string } =>
      typeof row.amfiCode === "string" && row.amfiCode.trim().length > 0,
  );
  if (coded.length === 0) {
    return { enabled: true, updated: 0, skipped: 0, message: "No holdings have an AMFI code yet" };
  }

  const unitRows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(like(settings.key, `${CAS_UNITS_PREFIX}%`));
  const unitsByHolding = new Map(
    unitRows.map((row) => [row.key.slice(CAS_UNITS_PREFIX.length), row.value]),
  );

  const url = options.url ?? (process.env.AMFI_NAV_URL?.trim() || DEFAULT_AMFI_NAV_URL);
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Could not download the AMFI NAV file (${response.status}).`);
  }
  const text = await response.text();
  const navs = parseAmfiNav(text);
  if (navs.size === 0) {
    throw new Error("The AMFI NAV file had no readable rows.");
  }

  const now = new Date();
  let updated = 0;
  let skipped = 0;
  db.transaction((tx) => {
    for (const holding of coded) {
      const nav = navs.get(holding.amfiCode.trim());
      if (!nav) {
        skipped += 1;
        continue;
      }
      const rawUnits = unitsByHolding.get(holding.id);
      const units = rawUnits != null ? Number(rawUnits) : NaN;
      if (!Number.isFinite(units) || units < 0) {
        skipped += 1;
        continue;
      }
      const valuePaise = Math.round(units * nav.nav * 100);
      tx.insert(invValuations)
        .values({
          id: randomUUID(),
          holdingId: holding.id,
          date: nav.date,
          valuePaise,
          note: "AMFI NAV",
          createdAt: now,
        })
        .onConflictDoUpdate({
          target: [invValuations.holdingId, invValuations.date],
          set: { valuePaise, note: "AMFI NAV", createdAt: now },
        })
        .run();
      updated += 1;
    }
  });

  return {
    enabled: true,
    updated,
    skipped,
    message: `updated ${updated} valuation${updated === 1 ? "" : "s"}${skipped > 0 ? `, skipped ${skipped}` : ""}`,
  };
}
