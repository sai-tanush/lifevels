import { Skeleton } from "@/components/ui/skeleton";

export default function LoginLoading() {
  return (
    <div className="w-full max-w-[336px] rounded-lg border border-border bg-bg p-6">
      <div className="flex flex-col items-center text-center">
        <Skeleton className="h-8 w-8 rounded-md" />
        <Skeleton className="mt-4 h-5 w-20" />
        <Skeleton className="mt-2 h-3.5 w-44" />
      </div>
      <div className="mt-6 space-y-4">
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-11 w-full rounded-md lg:h-9" />
        </div>
        <Skeleton className="h-11 w-full rounded-md" />
      </div>
    </div>
  );
}
