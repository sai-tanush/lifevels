import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";

export default function LifeOSLoading() {
  return (
    <Page>
      <div className="mb-6 md:mb-8">
        <Skeleton className="mb-3 h-7 w-7 md:h-10 md:w-10" />
        <Skeleton className="h-7 w-56 max-w-full rounded-md md:h-8" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full" />
      </div>
      <div className="space-y-8">
        <div>
          <div className="mb-2 flex items-center justify-between gap-4">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-40" />
          </div>
          <Skeleton className="h-1.5 w-full rounded-[2px]" />
        </div>
        {[0, 1, 2].map((row) => (
          <div key={row} className="space-y-3 border-t border-border pt-8">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3.5 w-full max-w-[480px]" />
            <Skeleton className="h-3.5 w-2/3 max-w-[320px]" />
          </div>
        ))}
      </div>
    </Page>
  );
}
