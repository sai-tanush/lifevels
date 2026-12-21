import { Skeleton } from "@/components/ui/skeleton";
import { SystemPanel } from "./system-panel";

function PanelSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <SystemPanel className="space-y-3">
      <Skeleton className="h-3 w-24 bg-[#3FA9FF]/15" />
      <Skeleton className="h-6 w-48 max-w-full bg-[#3FA9FF]/15" />
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton
          key={index}
          className="h-3.5 bg-[#3FA9FF]/10"
          style={{ width: `${90 - index * 14}%` }}
        />
      ))}
    </SystemPanel>
  );
}

export function HunterLoading({ variant }: { variant: "status" | "quest" | "log" | "records" }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading Hunter System">
      {variant === "status" ? (
        <div className="grid gap-6 min-[1100px]:grid-cols-[1.12fr_0.88fr] min-[1100px]:items-start">
          <PanelSkeleton lines={9} />
          <div className="space-y-6">
            <PanelSkeleton lines={5} />
            <PanelSkeleton lines={4} />
          </div>
        </div>
      ) : null}
      {variant === "quest" ? (
        <div className="grid gap-6 min-[1100px]:grid-cols-[1.12fr_0.88fr] min-[1100px]:items-start">
          <PanelSkeleton lines={8} />
          <div className="space-y-6">
            <PanelSkeleton lines={4} />
            <PanelSkeleton lines={3} />
          </div>
        </div>
      ) : null}
      {variant === "log" ? (
        <div className="grid gap-6 min-[1100px]:grid-cols-[0.85fr_1.15fr] min-[1100px]:items-start">
          <PanelSkeleton lines={3} />
          <PanelSkeleton lines={6} />
        </div>
      ) : null}
      {variant === "records" ? (
        <div className="grid gap-5 min-[1100px]:grid-cols-[0.82fr_1.18fr] min-[1100px]:items-start">
          <div className="space-y-5">
            <PanelSkeleton lines={4} />
            <PanelSkeleton lines={3} />
          </div>
          <div className="space-y-5">
            <PanelSkeleton lines={6} />
            <PanelSkeleton lines={5} />
          </div>
          <div className="space-y-5 min-[1100px]:col-span-2">
            <PanelSkeleton lines={5} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
