const BYTE_UNITS = ["KB", "MB", "GB", "TB"] as const;

/** Format a byte count with binary units and one decimal place where useful, e.g. "424.4 GB". */
export function formatBytes(bytes: number): string {
  const value = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
  if (value < 1024) return `${Math.round(value)} B`;
  let size = value / 1024;
  let unitIndex = 0;
  for (;;) {
    const rounded = Math.round(size * 10) / 10;
    if (rounded >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
      size = rounded / 1024;
      unitIndex += 1;
      continue;
    }
    const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return `${label} ${BYTE_UNITS[unitIndex]}`;
  }
}
