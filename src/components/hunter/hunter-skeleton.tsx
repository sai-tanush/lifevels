import { Skeleton } from "@/components/ui/skeleton";

function PanelSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="hp-panel space-y-3">
      <Skeleton className="h-3 w-24 bg-[#3FA9FF]/15" />
      <Skeleton className="h-6 w-48 max-w-full bg-[#3FA9FF]/15" />
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton
          key={index}
          className="h-3.5 bg-[#3FA9FF]/10"
          style={{ width: `${90 - index * 14}%` }}
        />
      ))}
    </div>
  );
}

export function HunterLoading({ variant }: { variant: "status" | "quest" | "log" | "records" }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading Hunter System">
      {variant === "status" ? (
        <>
          <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
            <PanelSkeleton lines={5} />
            <PanelSkeleton lines={4} />
          </div>
          <PanelSkeleton lines={3} />
          <PanelSkeleton lines={4} />
        </>
      ) : null}
      {variant === "quest" ? (
        <>
          <PanelSkeleton lines={6} />
          <PanelSkeleton lines={3} />
          <PanelSkeleton lines={3} />
        </>
      ) : null}
      {variant === "log" ? (
        <>
          <PanelSkeleton lines={3} />
          <PanelSkeleton lines={5} />
        </>
      ) : null}
      {variant === "records" ? (
        <>
          <PanelSkeleton lines={2} />
          <div className="grid gap-5 lg:grid-cols-2">
            <PanelSkeleton lines={4} />
            <PanelSkeleton lines={4} />
          </div>
          <PanelSkeleton lines={5} />
        </>
      ) : null}
    </div>
  );
}
