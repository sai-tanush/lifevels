"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { allocateStatAction } from "@/app/(hunter)/gym/actions";
import { STAT_KEYS, type StatKey } from "./types";
import { useHunterSystem } from "./system-provider";
import { CountUp } from "./count-up";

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
          title: "Stat Increased",
          message: `[${stat} increased by 1.]`,
          tone: "success",
          autoDismissMs: 3000,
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
      <div className="status-stat-grid">
        {STAT_KEYS.map((stat) => {
          const totalValue = derived[stat] + localAllocated[stat];
          const canAllocate = localAvailable > 0 && pendingStat === null;
          return (
            <div key={stat} className="status-stat">
              <div className="status-stat-head">
                <span className="status-stat-code">{stat}</span>
                <span className="status-stat-name">{meta[stat].label}</span>
              </div>
              <div className="status-stat-body">
                <div className="status-stat-figures">
                  <span className="status-stat-value">
                    <CountUp value={totalValue} />
                  </span>
                  <span className="status-stat-base">
                    {derived[stat]} base
                    {localAllocated[stat] > 0 ? ` + ${localAllocated[stat]} pts` : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleAllocate(stat)}
                  disabled={!canAllocate}
                  aria-label={`Add one stat point to ${stat}`}
                  title={
                    canAllocate ? `Allocate 1 point to ${stat}` : "No ability points available"
                  }
                  className={`hp-btn hp-btn-icon ${canAllocate ? "hp-btn-gold" : "hp-btn-ghost"}`}
                >
                  <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="status-ap mt-3">
        <span>Available ability points:</span>
        <strong>
          <CountUp value={localAvailable} />
        </strong>
      </div>

      {error ? (
        <p role="alert" className="hunter-mono mt-3 text-[11px] text-[#FF8A95]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
