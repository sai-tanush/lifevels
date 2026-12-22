import type { Metadata } from "next";
import { BarChart3 } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { getAnalyticsData, type AnalyticsSearchParams } from "@/server/services/analytics";
import { AnalyticsShell } from "./analytics-shell";
import type { QueryState } from "./query";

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
  const query: QueryState = { range: data.range, tab: data.tab };
  const shellKey = `${data.range.key}:${data.range.start}:${data.range.end}:${data.range.compare ? 1 : 0}:${data.tab}`;

  return (
    <Page wide className="@container">
      <PageHeader icon={BarChart3} title="Analytics" description="How the year is really going." />
      <AnalyticsShell key={shellKey} initialData={data} query={query} />
    </Page>
  );
}
