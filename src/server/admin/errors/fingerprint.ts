import { createHash } from "node:crypto";

const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const HEX_PATTERN = /\b0x[0-9a-f]+\b/gi;
const NUMBER_PATTERN = /\d+(?:[.,]\d+)*/g;

/** Normalises one fingerprint component: ids and numbers collapse, case and spacing settle. */
export function normalizeFingerprintPart(value: unknown): string {
  return String(value ?? "")
    .replace(UUID_PATTERN, "<uuid>")
    .replace(HEX_PATTERN, "<hex>")
    .replace(NUMBER_PATTERN, "<num>")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Stable grouping key for an error. Numbers (line numbers, ids, amounts,
 * timestamps) and UUIDs are normalised so the same bug groups across occurrences.
 */
export function fingerprint(
  source: string,
  name: string,
  message: string,
  topFrame = "",
): string {
  const parts = [
    normalizeFingerprintPart(source),
    normalizeFingerprintPart(name),
    normalizeFingerprintPart(message),
    normalizeFingerprintPart(topFrame),
  ];
  return createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 40);
}

/** The first `at ...` (or file:line) frame of a stack, trimmed and capped. */
export function topStackFrame(stack: string | null | undefined): string {
  const lines = String(stack ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return "";
  const atFrame = lines.find((line) => /^at\s/.test(line));
  if (atFrame) return atFrame.slice(0, 500);
  const fileFrame = lines.find((line) => /(?:https?:\/\/|file:\/\/|\/)[^\s]+:\d+/.test(line));
  return (fileFrame ?? lines[0] ?? "").slice(0, 500);
}
