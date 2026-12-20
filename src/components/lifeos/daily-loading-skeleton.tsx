import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export function DailyLoading() {
  return (
    <Page width="reading">
      <HeaderSkeleton icon actions titleClass="w-64" />

      <div className="mb-8 flex flex-nowrap items-center gap-1.5 sm:gap-2">
        <Skeleton className="h-10 w-24 shrink-0 rounded-md md:h-9" />
        <Skeleton className="h-11 min-w-0 flex-1 rounded-md md:h-9" />
        <Skeleton className="hidden h-9 w-16 shrink-0 rounded-md md:block" />
        <Skeleton className="h-11 w-11 shrink-0 rounded-md md:hidden" />
      </div>

      <SectionSkeleton titleClass="w-16">
        <div className="space-y-2">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center gap-2.5 px-1 py-1">
              <Skeleton className="h-3 w-5 shrink-0" />
              <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
              <Skeleton className="h-4 w-full max-w-[360px]" />
            </div>
          ))}
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-20" description={false}>
        <div className="space-y-4">
          <Skeleton className="h-11 w-full rounded-md md:h-9" />
          <div className="divide-y divide-border/70">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-start gap-3 py-3">
                <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-full max-w-[380px]" />
                  <Skeleton className="h-3 w-32" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-20">
        <div className="divide-y divide-border/70">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-36 max-w-full" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
              <Skeleton className="h-3 w-14 shrink-0" />
            </div>
          ))}
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-14">
        <div className="flex items-center gap-2">
          <Skeleton className="h-11 min-w-0 flex-1 rounded-md md:h-9" />
          <Skeleton className="h-11 w-16 shrink-0 rounded-md md:h-9" />
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-28">
        <div className="space-y-5">
          {[0, 1].map((row) => (
            <div key={row} className="w-full max-w-[420px] space-y-1.5">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-11 w-full rounded-md" />
              <div className="flex justify-between">
                <Skeleton className="h-2.5 w-8" />
                <Skeleton className="h-2.5 w-8" />
              </div>
            </div>
          ))}
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-16">
        <Skeleton className="min-h-[220px] w-full rounded-md" />
        <div className="mt-1.5 flex justify-between">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-10" />
        </div>
      </SectionSkeleton>
    </Page>
  );
}
