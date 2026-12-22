import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function IntegrationsSettingsLoading() {
  return (
    <Page width="reading">
      <HeaderSkeleton titleClass="w-36" actions />

      <SectionSkeleton titleClass="w-36">
        <div className="max-w-[680px] space-y-5">
          <div className="space-y-2">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex flex-wrap gap-x-3 gap-y-1">
                <Skeleton className="h-3.5 w-[136px] shrink-0" />
                <Skeleton className="h-3.5 w-44 max-w-full" />
              </div>
            ))}
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-9 w-28 rounded-md lg:h-8" />
              <Skeleton className="h-9 w-40 rounded-md lg:h-8" />
            </div>
            <div className="divide-y divide-border border-y border-border">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex min-h-11 items-center gap-3 py-2">
                  <Skeleton className="h-4 w-4 shrink-0" />
                  <Skeleton className="h-2.5 w-2.5 shrink-0 rounded-full" />
                  <Skeleton className="h-3.5 w-40 max-w-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </SectionSkeleton>

      <div className="mt-10">
        <SectionSkeleton titleClass="w-20">
          <div className="max-w-[680px] space-y-5">
            <div className="space-y-2">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex flex-wrap gap-x-3 gap-y-1">
                  <Skeleton className="h-3.5 w-[136px] shrink-0" />
                  <Skeleton className="h-3.5 w-44 max-w-full" />
                </div>
              ))}
            </div>
            <Skeleton className="h-9 w-28 rounded-md lg:h-8" />
          </div>
        </SectionSkeleton>
      </div>
    </Page>
  );
}
