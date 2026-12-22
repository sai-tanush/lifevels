import Link from "next/link";
import { Target } from "lucide-react";
import { StatTile } from "@/components/lifeos/stat-tile";
import { EmptyState } from "@/components/lifeos/empty-state";
import type { AnalyticsPageData } from "@/server/services/analytics";
import { GoalsView } from "./goals-view";
import type { QueryState } from "./query";
import { formatPercent } from "@/lib/format";
import { fmtNum } from "./shared";

export function GoalsTab({ data, query }: { data: AnalyticsPageData; query: QueryState }) {
  const { range, goals } = data;
  if (!goals) return null;
  const hasAny = goals.totals.total > 0 || goals.areas.length > 0;
  if (!hasAny) {
    return (
      <EmptyState
        icon={Target}
        title={`No goals overlap ${range.label} yet.`}
        action={
          <Link
            href="/goals"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text hover:underline"
          >
            <Target className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Plan goals
          </Link>
        }
      />
    );
  }
  return (
    <div>
      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 md:mb-12">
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
              ? `${formatPercent((goals.totals.completed / goals.totals.total) * 100)} of goals in period`
              : "No goals in period"
          }
        />
        <StatTile
          label="Behind schedule"
          value={fmtNum(goals.atRisk.length)}
          hint={
            goals.totals.active === 0
              ? "No active goals"
              : goals.atRisk.length > 0
                ? `Worst gap: ${goals.atRisk[0].gap.toFixed(0)} pts`
                : "All on pace"
          }
        />
      </div>
      <GoalsView goals={goals} range={range} query={query} />
    </div>
  );
}
