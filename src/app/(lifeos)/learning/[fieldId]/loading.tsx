import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";

export default function LearningFieldLoading() {
  return (
    <Page>
      <div className="mb-8 md:mb-10">
        <Skeleton className="mb-5 h-4 w-24" />
        <Skeleton className="mb-4 h-5 w-5" />
        <Skeleton className="h-8 w-48 max-w-full" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full" />
      </div>
      <div className="space-y-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
          {[0, 1, 2, 3].map((tile) => (
            <div key={tile} className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-3 w-28 max-w-full" />
            </div>
          ))}
        </div>
        <div className="space-y-3 border-t border-border pt-8">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-[92px] w-full rounded-md" />
        </div>
        <div className="grid gap-5 border-t border-border pt-8 md:grid-cols-3">
          {[0, 1, 2].map((column) => (
            <div key={column} className="space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-20 w-full rounded-md" />
              <Skeleton className="h-20 w-full rounded-md" />
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}
