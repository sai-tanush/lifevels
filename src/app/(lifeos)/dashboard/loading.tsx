import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function DashboardLoading() {
  return (
    <Page width="dashboard">
      <HeaderSkeleton titleClass="w-44" />

      <div className="mb-8 md:mb-12">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3 w-44" />
        </div>
        <Skeleton className="h-1.5 w-full rounded-[2px]" />
      </div>

      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @2xl:grid-cols-4 @2xl:gap-x-8 md:mb-12">
        {[0, 1, 2, 3].map((tile) => (
          <div key={tile} className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-16" />
            <Skeleton className="h-3 w-24 max-w-full" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-x-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <SectionSkeleton action>
            <div className="space-y-4">
              <div className="space-y-2">
                <Skeleton className="h-3 w-14" />
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center gap-3">
                    <Skeleton className="h-3 w-4 shrink-0" />
                    <Skeleton className="h-3.5 w-full max-w-[300px]" />
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <Skeleton className="h-3 w-20" />
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center gap-2.5 py-1.5">
                    <Skeleton className="h-4 w-4 shrink-0 rounded-full" />
                    <Skeleton className="h-3.5 w-full max-w-[320px]" />
                  </div>
                ))}
              </div>
            </div>
          </SectionSkeleton>
          <SectionSkeleton action>
            <div className="divide-y divide-border/70">
              {[0, 1].map((row) => (
                <div key={row} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Skeleton className="h-4 w-4 shrink-0 rounded-full" />
                    <Skeleton className="h-3.5 w-32 max-w-full" />
                  </div>
                  <Skeleton className="h-3 w-12 shrink-0" />
                </div>
              ))}
            </div>
          </SectionSkeleton>
        </div>

        <div className="min-w-0">
          <SectionSkeleton action>
            <Skeleton className="mb-5 h-4 w-48 max-w-full" />
            <div className="space-y-5">
              {[0, 1, 2].map((goal) => (
                <div key={goal} className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-40 max-w-full" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                    <Skeleton className="h-3 w-16 shrink-0" />
                  </div>
                  <Skeleton className="h-1.5 w-full rounded-[2px]" />
                </div>
              ))}
            </div>
          </SectionSkeleton>
          <SectionSkeleton action>
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-3 w-40 max-w-full" />
                </div>
                <Skeleton className="h-3 w-36" />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between gap-3">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-1.5 w-full rounded-[2px]" />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between gap-3">
                  <Skeleton className="h-3 w-36" />
                  <Skeleton className="h-3 w-10" />
                </div>
                <Skeleton className="h-1.5 w-full rounded-[2px]" />
              </div>
            </div>
          </SectionSkeleton>
          <SectionSkeleton action>
            <div className="space-y-3">
              <Skeleton className="h-3 w-28" />
              {[0, 1].map((row) => (
                <div key={row} className="flex items-center justify-between gap-3">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3 w-16" />
                </div>
              ))}
            </div>
          </SectionSkeleton>
        </div>
      </div>
    </Page>
  );
}
