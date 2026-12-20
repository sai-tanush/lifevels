"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { allocateStatAction } from "@/app/(hunter)/gym/actions";
import { STAT_KEYS, type StatKey } from "./types";
import { useHunterSystem } from "./system-provider";

type StatMeta = Record<StatKey, { label: string; blurb: string }>;

export function StatAllocator({
  derived,
  allocated,
  available,
  meta,
}: {
  derived: Record<StatKey, number>;
  allocated: Record<StatKey, number>;
  available: number;
  meta: StatMeta;
}) {
  const router = useRouter();
  const { notify } = useHunterSystem();
  const [localAllocated, setLocalAllocated] = React.useState(allocated);
  const [localAvailable, setLocalAvailable] = React.useState(available);
  const [pendingStat, setPendingStat] = React.useState<StatKey | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setLocalAllocated(allocated);
    setLocalAvailable(available);
  }, [allocated, available]);

  const handleAllocate = (stat: StatKey) => {
    if (pendingStat || localAvailable <= 0) return;
    setError(null);
    setPendingStat(stat);
    const previousAllocated = localAllocated;
    const previousAvailable = localAvailable;
    setLocalAllocated((current) => ({ ...current, [stat]: current[stat] + 1 }));
    setLocalAvailable((current) => Math.max(0, current - 1));

    void allocateStatAction({ stat })
      .then((result) => {
        if (!result.ok) {
          setLocalAllocated(previousAllocated);
          setLocalAvailable(previousAvailable);
          setError(result.error ?? "Could not allocate the point.");
          return;
        }
        notify({
          title: "Stat increased",
          message: `${stat} +1. Point allocated.`,
          tone: "success",
          autoDismissMs: 2800,
        });
        router.refresh();
      })
      .catch(() => {
        setLocalAllocated(previousAllocated);
        setLocalAvailable(previousAvailable);
        setError("Could not allocate the point.");
      })
      .finally(() => setPendingStat(null));
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="hp-label">Stat points available</span>
        <span
          className="hunter-mono text-[14px] font-bold"
          style={{ color: localAvailable > 0 ? "#F5C451" : "#8FA9CC" }}
        >
          {localAvailable}
        </span>
      </div>
      <p className="hunter-mono mb-3 text-[10.5px] leading-relaxed text-[#8FA9CC]">
        1 point per gym level. Base stats grow from logged training load.
      </p>

      <ul className="space-y-2">
        {STAT_KEYS.map((stat) => {
          const totalValue = derived[stat] + localAllocated[stat];
          return (
            <li
              key={stat}
              className="flex items-center gap-3 border border-[#3FA9FF]/15 bg-[#05070F]/45 px-3 py-2.5"
            >
              <div className="w-14 shrink-0">
                <span className="hunter-display block text-[18px] leading-none font-bold text-[#DCEBFF]">
                  {stat}
                </span>
                <span className="hunter-mono mt-1 block text-[9px] uppercase tracking-[0.1em] text-[#8FA9CC]">
                  {meta[stat].label}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="hunter-mono text-[20px] leading-none font-bold text-[#3FA9FF]">
                    {totalValue}
                  </span>
                  <span className="hunter-mono text-[10px] text-[#8FA9CC]">
                    {derived[stat]} base
                    {localAllocated[stat] > 0 ? ` + ${localAllocated[stat]} pts` : ""}
                  </span>
                </div>
                <p className="mt-1 hidden text-[11px] leading-snug text-[#8FA9CC]/85 sm:block">
                  {meta[stat].blurb}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleAllocate(stat)}
                disabled={localAvailable <= 0 || pendingStat !== null}
                aria-label={`Add one stat point to ${stat}`}
                className="hp-btn h-11 w-11 shrink-0 px-0 text-[18px]"
              >
                <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>

      {error ? (
        <p role="alert" className="hunter-mono mt-3 text-[11px] text-[#FF8A95]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
