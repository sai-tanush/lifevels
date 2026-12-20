import { StatTile } from "@/components/lifeos/stat-tile";
import type { AnalyticsPageData } from "@/server/services/analytics";
import { GoalsView } from "./goals-view";
import type { QueryState } from "./controls";
import { fmtNum } from "./shared";

export function GoalsTab({
  data,
  query,
}: {
  data: AnalyticsPageData;
  query: QueryState;
}) {
  const { range, goals } = data;
  if (!goals) return null;
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
        <StatTile
          label="Active goals"
          value={fmtNum(goals.totals.active)}
          hint={`Overlapping ${range.label}`}
        />
        <StatTile
          label="Completed"
          value={fmtNum(goals.totals.completed)}
          hint={
            goals.totals.total > 0
              ? `${Math.round((goals.totals.completed / goals.totals.total) * 100)}% of goals in period`
              : "No goals in period"
          }
        />
        <StatTile
          label="Behind schedule"
          value={fmtNum(goals.atRisk.length)}
          hint={
            goals.atRisk.length > 0
              ? `Worst gap: ${goals.atRisk[0].gap.toFixed(0)} pts`
              : "All on pace"
          }
        />
      </div>
      <GoalsView goals={goals} range={range} query={query} />
    </div>
  );
}
