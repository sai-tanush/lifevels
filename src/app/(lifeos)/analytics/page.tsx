import type { Metadata } from "next";
import { BarChart3 } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import {
  getAnalyticsData,
  type AnalyticsSearchParams,
} from "@/server/services/analytics";
import { AnalyticsControls } from "./controls";
import { OverviewTab } from "./overview-tab";
import { GoalsTab } from "./goals-tab";
import { HabitsTab } from "./habits-tab";
import { BodyTab } from "./body-tab";
import { LearningTab } from "./learning-tab";
import { FinanceTab } from "./finance-tab";
import { GymTab } from "./gym-tab";
import { MoodTab } from "./mood-tab";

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
    <Page wide>
      <PageHeader
        icon={BarChart3}
        title="Analytics"
        description="One page for the whole year: goals, habits, money, body, learning, gym and mood. Pick a range, then explore each area."
      />
      <AnalyticsControls range={data.range} tab={data.tab} />

      {data.tab === "overview" ? <OverviewTab data={data} query={query} /> : null}
      {data.tab === "goals" ? <GoalsTab data={data} query={query} /> : null}
      {data.tab === "habits" ? <HabitsTab data={data} /> : null}
      {data.tab === "body" ? <BodyTab data={data} /> : null}
      {data.tab === "learning" ? <LearningTab data={data} /> : null}
      {data.tab === "finance" ? <FinanceTab data={data} /> : null}
      {data.tab === "gym" ? <GymTab data={data} /> : null}
      {data.tab === "mood" ? <MoodTab data={data} /> : null}
    </Page>
  );
}
