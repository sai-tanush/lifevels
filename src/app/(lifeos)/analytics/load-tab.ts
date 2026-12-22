"use server";

import {
  getAnalyticsData,
  type AnalyticsPageData,
  type AnalyticsSearchParams,
} from "@/server/services/analytics";

export async function loadAnalyticsTabAction(
  params: AnalyticsSearchParams,
): Promise<AnalyticsPageData> {
  return getAnalyticsData({
    range: params.range,
    from: params.from,
    to: params.to,
    tab: params.tab,
    compare: params.compare,
  });
}
