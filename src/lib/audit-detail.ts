export type AuditDetailField = {
  key: string;
  label: string;
  value: string;
};

export type AuditDetailView = {
  fields: AuditDetailField[];
  raw: string;
};

/** Turn a camelCase or snake_case detail key into a readable label. */
export function humanizeAuditKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!spaced) return "Detail";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function scalarText(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value === "" ? "—" : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "bigint") return value.toString();
  return String(value);
}

function valueText(value: unknown): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    if (value.every((item) => item === null || typeof item !== "object")) {
      return value.map(scalarText).join(", ");
    }
    return JSON.stringify(value);
  }
  if (value && typeof value === "object") {
    if (Object.keys(value).length === 0) return "{}";
    return JSON.stringify(value);
  }
  return scalarText(value);
}

/**
 * Parse an already redacted audit detail JSON string into readable key/value
 * fields for chips. Nested objects are serialized, never coerced to
 * "[object Object]"; malformed or primitive payloads keep a readable value.
 */
export function formatAuditDetail(detailJson: string): AuditDetailView {
  const raw = typeof detailJson === "string" ? detailJson.trim() : "";
  if (!raw || raw === "{}") return { fields: [], raw };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { fields: [{ key: "detail", label: "Detail", value: raw }], raw };
  }
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return { fields: [], raw };
    return {
      fields: parsed.map((item, index) => ({
        key: String(index),
        label: `Item ${index + 1}`,
        value: valueText(item),
      })),
      raw,
    };
  }
  if (parsed && typeof parsed === "object") {
    const entries = Object.entries(parsed as Record<string, unknown>);
    if (entries.length === 0) return { fields: [], raw };
    return {
      fields: entries.map(([key, value]) => ({
        key,
        label: humanizeAuditKey(key),
        value: valueText(value),
      })),
      raw,
    };
  }
  return {
    fields: [{ key: "detail", label: "Detail", value: valueText(parsed) }],
    raw,
  };
}
