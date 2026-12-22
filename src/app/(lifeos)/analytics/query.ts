import type { AnalyticsRange, AnalyticsTab } from "@/server/services/analytics";

export type QueryState = {
  range: AnalyticsRange;
  tab: AnalyticsTab;
};

export function analyticsHref(
  state: QueryState,
  overrides: { tab?: AnalyticsTab; rangeKey?: string; from?: string; to?: string; compare?: boolean },
): string {
  const params = new URLSearchParams();
  const rangeKey = overrides.rangeKey ?? state.range.key;
  const tab = overrides.tab ?? state.tab;
  const compare = overrides.compare ?? state.range.compare;
  params.set("range", rangeKey);
  if (rangeKey === "custom") {
    params.set("from", overrides.from ?? state.range.start);
    params.set("to", overrides.to ?? state.range.end);
  }
  if (tab !== "overview") params.set("tab", tab);
  if (!compare) params.set("compare", "0");
  return `/analytics?${params.toString()}`;
}
