import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";

export default function LearningLoading() {
  return (
    <Page>
      <div className="mb-8 md:mb-10">
        <Skeleton className="mb-4 h-5 w-5" />
        <Skeleton className="h-8 w-40 max-w-full" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      </div>
      <div className="space-y-8">
        <div className="space-y-4">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center justify-between gap-4 border-t border-border pt-4 first:border-t-0 first:pt-0">
              <div className="flex items-center gap-3">
                <Skeleton className="h-8 w-8 rounded-md" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-40 max-w-full" />
                </div>
              </div>
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
        <div className="space-y-3 border-t border-border pt-8">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-3.5 w-full max-w-[420px]" />
          <Skeleton className="h-1.5 w-full rounded-[2px]" />
        </div>
      </div>
    </Page>
  );
}
