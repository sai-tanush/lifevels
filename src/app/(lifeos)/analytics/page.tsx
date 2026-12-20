import type { Metadata } from "next";
import { Suspense } from "react";
import { BarChart3 } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getAnalyticsData,
  type AnalyticsPageData,
  type AnalyticsSearchParams,
} from "@/server/services/analytics";
import { AnalyticsControls } from "./controls";
import { OverviewTab } from "./overview-tab";
import type { QueryState } from "./query";

const tabPanelLoading = (
  <div className="space-y-8" aria-busy="true" aria-label="Loading analytics tab">
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="space-y-2">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-3 w-28" />
        </div>
      ))}
    </div>
    <div className="space-y-3">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-3.5 w-72 max-w-full" />
      <Skeleton className="h-[240px] w-full" />
    </div>
  </div>
);

async function AnalyticsTab({ data, query }: { data: AnalyticsPageData; query: QueryState }) {
  switch (data.tab) {
    case "overview":
      return <OverviewTab data={data} query={query} />;
    case "goals": {
      const { GoalsTab } = await import("./goals-tab");
      return <GoalsTab data={data} query={query} />;
    }
    case "habits": {
      const { HabitsTab } = await import("./habits-tab");
      return <HabitsTab data={data} />;
    }
    case "body": {
      const { BodyTab } = await import("./body-tab");
      return <BodyTab data={data} />;
    }
    case "learning": {
      const { LearningTab } = await import("./learning-tab");
      return <LearningTab data={data} />;
    }
    case "finance": {
      const { FinanceTab } = await import("./finance-tab");
      return <FinanceTab data={data} />;
    }
    case "gym": {
      const { GymTab } = await import("./gym-tab");
      return <GymTab data={data} />;
    }
    case "mood": {
      const { MoodTab } = await import("./mood-tab");
      return <MoodTab data={data} />;
    }
  }
}

export const metadata: Metadata = { title: "Analytics" };

type RawSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const search: AnalyticsSearchParams = {
    range: first(params.range),
    from: first(params.from),
    to: first(params.to),
    tab: first(params.tab),
    compare: first(params.compare),
  };
  const data = await getAnalyticsData(search);
  const query = { range: data.range, tab: data.tab };

  return (
    <Page wide className="@container">
      <PageHeader icon={BarChart3} title="Analytics" description="How the year is really going." />
      <AnalyticsControls range={data.range} tab={data.tab} />

      <Suspense fallback={tabPanelLoading}>
        <AnalyticsTab data={data} query={query} />
      </Suspense>
    </Page>
  );
}
