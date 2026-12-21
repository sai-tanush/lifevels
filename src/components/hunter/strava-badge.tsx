"use client";

import * as React from "react";

export type StravaImportMark = { imported: boolean; duplicate: boolean };

const EMPTY_MARK: StravaImportMark = { imported: false, duplicate: false };
const markCache = new Map<string, StravaImportMark>();

export function useStravaImportMarks(workoutIds: string[]): Record<string, StravaImportMark> {
  const key = React.useMemo(() => workoutIds.filter(Boolean).join(","), [workoutIds]);
  const [marks, setMarks] = React.useState<Record<string, StravaImportMark>>({});

  React.useEffect(() => {
    if (!key) return;
    const ids = key.split(",");
    const missing = ids.filter((id) => !markCache.has(id));
    if (missing.length === 0) {
      const next: Record<string, StravaImportMark> = {};
      for (const id of ids) next[id] = markCache.get(id) ?? EMPTY_MARK;
      setMarks(next);
      return;
    }
    let cancelled = false;
    fetch(`/api/integrations/strava/imported?workoutIds=${encodeURIComponent(missing.join(","))}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { imported?: string[]; duplicateIds?: string[] } | null) => {
        if (!data) return;
        const imported = new Set(data.imported ?? []);
        const duplicates = new Set(data.duplicateIds ?? []);
        for (const id of missing) {
          markCache.set(id, { imported: imported.has(id), duplicate: duplicates.has(id) });
        }
        if (cancelled) return;
        const next: Record<string, StravaImportMark> = {};
        for (const id of ids) next[id] = markCache.get(id) ?? EMPTY_MARK;
        setMarks(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key]);

  return marks;
}

export function FromStravaBadge({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <span
      title={duplicate ? "Possible duplicate of a manual workout" : "Imported from Strava"}
      className="hunter-mono inline-flex shrink-0 items-center border border-[#3FA9FF]/45 bg-[#3FA9FF]/10 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#7CC7FF]"
    >
      From Strava{duplicate ? " · Duplicate?" : ""}
    </span>
  );
}
