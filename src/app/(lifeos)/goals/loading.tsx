import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton } from "@/components/lifeos/loading-skeleton";

function GoalRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <ul className="divide-y divide-border/70">
      {Array.from({ length: rows }).map((_, index) => (
        <li key={index} className="py-3">
          <div className="px-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3 w-36 max-w-full" />
              </div>
              <Skeleton className="h-3 w-14 shrink-0" />
            </div>
            <Skeleton className="mt-2 h-1 w-full rounded-[2px]" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function GoalsLoading() {
  return (
    <Page>
      <HeaderSkeleton titleClass="w-24" actions="two" />

      <div className="mb-6 flex items-center gap-1 overflow-hidden">
        {[0, 1, 2, 3].map((tab) => (
          <Skeleton key={tab} className="h-8 w-28 shrink-0 rounded-md" />
        ))}
      </div>

      <div className="space-y-8">
        {[0, 1].map((group) => (
          <section key={group}>
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Skeleton className="h-2 w-2 rounded-full" />
                <Skeleton className="h-3.5 w-24" />
              </div>
              <Skeleton className="h-5 w-5 rounded-full" />
            </div>
            <GoalRowsSkeleton rows={group === 0 ? 3 : 2} />
          </section>
        ))}
      </div>
    </Page>
  );
}
