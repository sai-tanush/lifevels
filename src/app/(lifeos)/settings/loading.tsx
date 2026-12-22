import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton, FieldSkeleton } from "@/components/lifeos/loading-skeleton";

export default function SettingsLoading() {
  return (
    <Page width="reading">
      <HeaderSkeleton titleClass="w-28" />

      <SectionSkeleton titleClass="w-24">
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldSkeleton hint />
            <FieldSkeleton hint />
            <FieldSkeleton hint />
          </div>
          <Skeleton className="h-9 w-32 rounded-md lg:h-8" />
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-16">
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_132px_112px_auto] sm:items-end">
            <FieldSkeleton labelClass="w-16" hint={false} />
            <FieldSkeleton labelClass="w-10" hint={false} />
            <FieldSkeleton labelClass="w-10" hint={false} />
            <Skeleton className="h-11 w-24 rounded-md lg:h-9" />
          </div>
          <div className="divide-y divide-border border-t border-border">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <Skeleton className="h-8 w-8 shrink-0 rounded-md" />
                  <Skeleton className="h-11 w-full max-w-[240px] rounded-md lg:h-9" />
                </div>
                <div className="flex items-center gap-2 pl-[42px] sm:pl-0">
                  <Skeleton className="h-11 w-[128px] rounded-md lg:h-9" />
                  <Skeleton className="h-11 w-[112px] rounded-md lg:h-9" />
                  <Skeleton className="h-9 w-16 rounded-md lg:h-8" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-20">
        <ul className="max-w-[640px] divide-y divide-border border-y border-border">
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex min-h-11 items-center gap-3 py-2.5">
              <Skeleton className="h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-48 max-w-full" />
              </div>
              <Skeleton className="h-4 w-4 shrink-0" />
            </li>
          ))}
        </ul>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-20">
        <div className="max-w-[640px] space-y-3">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-5/6" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
      </SectionSkeleton>
    </Page>
  );
}
