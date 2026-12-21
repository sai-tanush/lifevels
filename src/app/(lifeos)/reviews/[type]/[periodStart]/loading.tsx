import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function ReviewDetailLoading() {
  return (
    <Page width="reading">
      <HeaderSkeleton titleClass="w-48" actions />

      <div className="mb-8 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
        <Skeleton className="h-3 w-40" />
      </div>

      <SectionSkeleton titleClass="w-28">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((tile) => (
            <div key={tile} className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-16" />
              <Skeleton className="h-3 w-28 max-w-full" />
            </div>
          ))}
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-24">
        <div className="space-y-6">
          {[0, 1, 2].map((prompt) => (
            <div key={prompt} className="space-y-1.5">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="min-h-[104px] w-full rounded-md" />
            </div>
          ))}
          <Skeleton className="h-11 w-28 rounded-md lg:h-9" />
        </div>
      </SectionSkeleton>
    </Page>
  );
}
