import JSZip from "jszip";
import { getUserDb } from "@/server/db/context";
import { todayISO } from "@/lib/dates";

export type ExportRow = Record<string, unknown>;

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** Credentials that stay in the database/backups and never go into shared exports. */
const SECRET_COLUMNS: Record<string, readonly string[]> = {
  integrations: ["tokens_encrypted"],
  push_subscriptions: ["p256dh", "auth"],
};

/** Setting rows kept out of shared exports (model provider settings + encrypted keys). */
export const EXCLUDED_SETTINGS_PREFIXES = ["agent."] as const;

function isExcludedSettingRow(row: ExportRow): boolean {
  const key = typeof row.key === "string" ? row.key : "";
  return EXCLUDED_SETTINGS_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export async function listExportTables(): Promise<string[]> {
  const sqlite = (await getUserDb()).sqlite;
  const rows = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as Array<{ name: string }>;
  return rows
    .map((row) => row.name)
    .filter((name) => !name.startsWith("sqlite_") && !name.startsWith("__drizzle"));
}

export async function exportTableColumns(table: string): Promise<string[]> {
  const sqlite = (await getUserDb()).sqlite;
  const rows = sqlite.prepare(`PRAGMA table_info(${quoteIdent(table)})`).all() as Array<{
    name: string;
  }>;
  const secret = new Set(SECRET_COLUMNS[table] ?? []);
  return rows.map((row) => row.name).filter((name) => !secret.has(name));
}

export async function exportTableRows(table: string): Promise<ExportRow[]> {
  const sqlite = (await getUserDb()).sqlite;
  const columns = await exportTableColumns(table);
  if (columns.length === 0) return [];
  const select = columns.map(quoteIdent).join(", ");
  const rows = sqlite.prepare(`SELECT ${select} FROM ${quoteIdent(table)}`).all() as ExportRow[];
  if (table === "settings") return rows.filter((row) => !isExcludedSettingRow(row));
  return rows;
}

export async function exportAllTables(): Promise<{
  app: string;
  exportedAt: string;
  tables: Record<string, ExportRow[]>;
}> {
  const tables: Record<string, ExportRow[]> = {};
  for (const table of await listExportTables()) {
    tables[table] = await exportTableRows(table);
  }
  return { app: "Lifevels", exportedAt: new Date().toISOString(), tables };
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text: string;
  if (typeof value === "object") {
    text = JSON.stringify(value);
  } else if (typeof value === "boolean") {
    text = value ? "true" : "false";
  } else {
    text = String(value);
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export async function tableToCsv(table: string): Promise<string> {
  const columns = await exportTableColumns(table);
  if (columns.length === 0) return "";
  const rows = await exportTableRows(table);
  const lines = [columns.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(row[column])).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export async function exportCsvZip(): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const table of await listExportTables()) {
    zip.file(`${table}.csv`, await tableToCsv(table));
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export function exportStamp(): string {
  return todayISO("Asia/Kolkata");
}
