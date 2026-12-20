import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, FieldSkeleton } from "@/components/lifeos/loading-skeleton";

export default function VisionLoading() {
  return (
    <Page width="reading">
      <HeaderSkeleton titleClass="w-24" />

      <div className="mb-10 max-w-[760px] space-y-2">
        <Skeleton className="h-6 w-2/3 max-w-[520px]" />
        <Skeleton className="h-4 w-full max-w-[600px]" />
        <Skeleton className="h-4 w-3/4 max-w-[440px]" />
      </div>

      <div className="space-y-8 md:space-y-12">
        <div className="space-y-5">
          <FieldSkeleton labelClass="w-24" className="max-w-[640px]" hint={false} />
          <FieldSkeleton
            labelClass="w-32"
            controlClass="h-[84px]"
            className="max-w-[760px]"
            hint={false}
          />
        </div>

        <div className="border-t border-border pt-8 md:pt-12">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-1.5 h-3 w-64 max-w-full" />
          <div className="mt-4 divide-y divide-border/70">
            {[0, 1, 2].map((row) => (
              <div key={row} className="grid gap-2.5 py-5 md:grid-cols-[180px_minmax(0,1fr)] md:gap-6">
                <Skeleton className="mt-1 h-4 w-28" />
                <Skeleton className="h-[68px] w-full rounded-md" />
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-border pt-6">
          <Skeleton className="h-11 w-28 rounded-md md:h-9" />
        </div>
      </div>
    </Page>
  );
}
