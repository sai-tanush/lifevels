import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function NotificationsSettingsLoading() {
  return (
    <Page width="reading">
      <HeaderSkeleton titleClass="w-40" actions />

      <SectionSkeleton titleClass="w-28">
        <div className="max-w-[640px] space-y-4">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-4 w-4 shrink-0" />
            <Skeleton className="h-3.5 w-56 max-w-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-40 rounded-md md:h-8" />
            <Skeleton className="h-9 w-24 rounded-md md:h-8" />
          </div>
          <Skeleton className="h-3 w-full" />
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-24">
        <div className="max-w-[680px]">
          <ul className="divide-y divide-border border-y border-border">
            {[0, 1, 2, 3].map((row) => (
              <li key={row} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
                <div className="min-w-0 flex-1 basis-[220px] space-y-1.5">
                  <Skeleton className="h-4 w-40 max-w-full" />
                  <Skeleton className="h-3 w-56 max-w-full" />
                </div>
                <div className="flex items-center gap-2">
                  <Skeleton className="h-9 w-24 rounded-md md:h-8" />
                  <Skeleton className="h-6 w-10 rounded-full" />
                </div>
              </li>
            ))}
          </ul>
          <Skeleton className="mt-3 h-3 w-2/3 max-w-[420px]" />
        </div>
      </SectionSkeleton>
    </Page>
  );
}
