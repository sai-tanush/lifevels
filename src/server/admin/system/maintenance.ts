import { eq } from "drizzle-orm";
import { systemDb } from "@/server/system/client";
import { systemSettings } from "@/server/system/schema";

export const MAINTENANCE_BANNER_KEY = "maintenance_banner";
export const MAINTENANCE_BANNER_MAX_LENGTH = 200;

/**
 * Reduces a banner to one line of plain text: script/style blocks are dropped,
 * HTML tags and stray angle brackets are removed, control characters collapse
 * to spaces, and the result is capped at 200 characters.
 */
export function sanitizeBannerText(value: unknown): string {
  const raw = typeof value === "string" ? value : value == null ? "" : String(value);
  const text = raw
    .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, MAINTENANCE_BANNER_MAX_LENGTH).trim();
}

/** The sanitized banner text stored in system_settings, or null when unset. */
export function getMaintenanceBanner(): string | null {
  try {
    const row = systemDb
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, MAINTENANCE_BANNER_KEY))
      .get();
    const text = sanitizeBannerText(row?.value ?? "");
    return text || null;
  } catch {
    return null;
  }
}

/** Stores sanitized plain text, or clears the banner when nothing is left. */
export function setMaintenanceBannerValue(
  raw: unknown,
  now: Date = new Date(),
): string | null {
  const text = sanitizeBannerText(raw);
  if (!text) {
    systemDb.delete(systemSettings).where(eq(systemSettings.key, MAINTENANCE_BANNER_KEY)).run();
    return null;
  }
  systemDb
    .insert(systemSettings)
    .values({ key: MAINTENANCE_BANNER_KEY, value: text, updatedAt: now })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: text, updatedAt: now },
    })
    .run();
  return text;
}
