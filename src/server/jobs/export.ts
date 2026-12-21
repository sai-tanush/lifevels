import JSZip from "jszip";
import { sqlite } from "@/server/db/client";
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

export function listExportTables(): string[] {
  const rows = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as Array<{ name: string }>;
  return rows
    .map((row) => row.name)
    .filter((name) => !name.startsWith("sqlite_") && !name.startsWith("__drizzle"));
}

export function exportTableColumns(table: string): string[] {
  const rows = sqlite.prepare(`PRAGMA table_info(${quoteIdent(table)})`).all() as Array<{
    name: string;
  }>;
  const secret = new Set(SECRET_COLUMNS[table] ?? []);
  return rows.map((row) => row.name).filter((name) => !secret.has(name));
}

export function exportTableRows(table: string): ExportRow[] {
  const columns = exportTableColumns(table);
  if (columns.length === 0) return [];
  const select = columns.map(quoteIdent).join(", ");
  return sqlite.prepare(`SELECT ${select} FROM ${quoteIdent(table)}`).all() as ExportRow[];
}

export function exportAllTables(): {
  app: string;
  exportedAt: string;
  tables: Record<string, ExportRow[]>;
} {
  const tables: Record<string, ExportRow[]> = {};
  for (const table of listExportTables()) {
    tables[table] = exportTableRows(table);
  }
  return { app: "Year Planner", exportedAt: new Date().toISOString(), tables };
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

export function tableToCsv(table: string): string {
  const columns = exportTableColumns(table);
  if (columns.length === 0) return "";
  const rows = exportTableRows(table);
  const lines = [columns.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(row[column])).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export async function exportCsvZip(): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const table of listExportTables()) {
    zip.file(`${table}.csv`, tableToCsv(table));
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export function exportStamp(): string {
  return todayISO("Asia/Kolkata");
}
