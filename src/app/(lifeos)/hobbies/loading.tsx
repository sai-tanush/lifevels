import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";

export default function HobbiesLoading() {
  return (
    <Page>
      <div className="mb-8 md:mb-10">
        <Skeleton className="mb-4 h-5 w-5" />
        <Skeleton className="h-8 w-40 max-w-full" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      </div>
      <div className="space-y-6">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex flex-col gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0 sm:flex-row sm:justify-between">
            <div className="flex-1 space-y-3">
              <div className="flex items-center gap-3">
                <Skeleton className="h-8 w-8 rounded-md" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-52 max-w-full" />
                </div>
              </div>
              <Skeleton className="ml-11 h-1.5 w-full rounded-[2px]" />
            </div>
            <Skeleton className="ml-11 h-8 w-28 sm:ml-0" />
          </div>
        ))}
      </div>
    </Page>
  );
}
