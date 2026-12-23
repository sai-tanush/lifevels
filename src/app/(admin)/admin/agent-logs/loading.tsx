import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";
import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";

export default function AdminAgentLogsLoading() {
  return (
    <Page width="dashboard">
      <HeaderSkeleton icon actions={false} />
      <SectionSkeleton titleClass="w-28">
        <Skeleton className="h-28 w-full rounded-lg" />
      </SectionSkeleton>
      <SectionSkeleton titleClass="w-32">
        <Skeleton className="h-48 w-full rounded-lg" />
      </SectionSkeleton>
      <SectionSkeleton titleClass="w-20">
        <Skeleton className="h-64 w-full rounded-lg" />
      </SectionSkeleton>
    </Page>
  );
}
