"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import type {
  AnalyticsPageData,
  AnalyticsSearchParams,
  AnalyticsTab,
} from "@/server/services/analytics";
import { AnalyticsControls, TAB_LINKS } from "./controls";
import { analyticsHref, type QueryState } from "./query";
import { loadAnalyticsTabAction } from "./load-tab";
import { AnalyticsTabSkeleton } from "./tab-skeleton";
import { OverviewTab } from "./overview-tab";
import { GoalsTab } from "./goals-tab";
import { HabitsTab } from "./habits-tab";
import { BodyTab } from "./body-tab";
import { LearningTab } from "./learning-tab";
import { FinanceTab } from "./finance-tab";
import { GymTab } from "./gym-tab";
import { MoodTab } from "./mood-tab";

function isTab(value: string | null): value is AnalyticsTab {
  return TAB_LINKS.some((link) => link.key === value);
}

function TabPanel({ data, query }: { data: AnalyticsPageData; query: QueryState }) {
  switch (data.tab) {
    case "overview":
      return <OverviewTab data={data} query={query} />;
    case "goals":
      return <GoalsTab data={data} query={query} />;
    case "habits":
      return <HabitsTab data={data} />;
    case "body":
      return <BodyTab data={data} />;
    case "learning":
      return <LearningTab data={data} />;
    case "finance":
      return <FinanceTab data={data} />;
    case "gym":
      return <GymTab data={data} />;
    case "mood":
      return <MoodTab data={data} />;
  }
}

type IdleWindow = Window & {
  requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
  cancelIdleCallback?: (handle: number) => void;
};

export function AnalyticsShell({
  initialData,
  query,
}: {
  initialData: AnalyticsPageData;
  query: QueryState;
}) {
  const { range } = query;
  const [activeTab, setActiveTab] = React.useState<AnalyticsTab>(initialData.tab);
  const [cache, setCache] = React.useState<Partial<Record<AnalyticsTab, AnalyticsPageData>>>(() => ({
    [initialData.tab]: initialData,
  }));
  const [failedTab, setFailedTab] = React.useState<AnalyticsTab | null>(null);
  const cacheRef = React.useRef(cache);
  cacheRef.current = cache;
  const inflightRef = React.useRef(new Map<AnalyticsTab, Promise<AnalyticsPageData | null>>());

  const rangeParams = React.useMemo<AnalyticsSearchParams>(
    () => ({
      range: range.key,
      from: range.key === "custom" ? range.start : undefined,
      to: range.key === "custom" ? range.end : undefined,
      compare: range.compare ? undefined : "0",
    }),
    [range.key, range.start, range.end, range.compare],
  );

  const loadTab = React.useCallback(
    (tab: AnalyticsTab, options?: { force?: boolean }): Promise<AnalyticsPageData | null> => {
      if (!options?.force) {
        const cached = cacheRef.current[tab];
        if (cached) return Promise.resolve(cached);
        const pending = inflightRef.current.get(tab);
        if (pending) return pending;
      }
      setFailedTab((prev) => (prev === tab ? null : prev));
      const promise = loadAnalyticsTabAction({ ...rangeParams, tab })
        .then((data) => {
          setCache((prev) => ({ ...prev, [tab]: data }));
          setFailedTab((prev) => (prev === tab ? null : prev));
          return data as AnalyticsPageData | null;
        })
        .catch(() => {
          setFailedTab(tab);
          return null;
        })
        .finally(() => {
          inflightRef.current.delete(tab);
        });
      inflightRef.current.set(tab, promise);
      return promise;
    },
    [rangeParams],
  );

  const selectTab = React.useCallback(
    (tab: AnalyticsTab) => {
      if (tab === activeTab) return;
      if (typeof window !== "undefined") {
        const href = analyticsHref({ range, tab: activeTab }, { tab });
        window.history.pushState({ tab }, "", href);
      }
      setActiveTab(tab);
      void loadTab(tab);
    },
    [activeTab, loadTab, range],
  );

  const prefetchTab = React.useCallback(
    (tab: AnalyticsTab) => {
      if (cacheRef.current[tab]) return;
      void loadTab(tab);
    },
    [loadTab],
  );

  React.useEffect(() => {
    if (!cache[activeTab] && !inflightRef.current.has(activeTab)) {
      void loadTab(activeTab);
    }
  }, [activeTab, cache, loadTab]);

  React.useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get("tab");
      const next: AnalyticsTab = isTab(fromUrl) ? fromUrl : "overview";
      setActiveTab(next);
      if (!cacheRef.current[next]) void loadTab(next);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [loadTab]);

  React.useEffect(() => {
    if (!cache[activeTab]) return;
    const index = TAB_LINKS.findIndex((link) => link.key === activeTab);
    const next = TAB_LINKS[(index + 1) % TAB_LINKS.length]?.key;
    if (!next || cache[next]) return;

    let cancelled = false;
    const idleWindow = window as IdleWindow;
    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;

    const run = () => {
      if (cancelled) return;
      void loadTab(next);
    };

    if (typeof idleWindow.requestIdleCallback === "function") {
      idleHandle = idleWindow.requestIdleCallback(run, { timeout: 1200 });
    } else {
      timeoutHandle = window.setTimeout(run, 350);
    }

    return () => {
      cancelled = true;
      if (idleHandle != null) idleWindow.cancelIdleCallback?.(idleHandle);
      if (timeoutHandle != null) window.clearTimeout(timeoutHandle);
    };
  }, [activeTab, cache, loadTab]);

  const data = cache[activeTab];
  const activeQuery: QueryState = { range, tab: activeTab };

  return (
    <>
      <AnalyticsControls
        range={range}
        tab={activeTab}
        onTabSelect={selectTab}
        onTabPrefetch={prefetchTab}
      />
      {data ? (
        <TabPanel data={data} query={activeQuery} />
      ) : failedTab === activeTab ? (
        <div className="space-y-3 rounded-lg border border-border p-4 text-[13px] text-text-muted">
          <p>Could not load this section.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setFailedTab(null);
              void loadTab(activeTab, { force: true });
            }}
          >
            Try again
          </Button>
        </div>
      ) : (
        <AnalyticsTabSkeleton />
      )}
    </>
  );
}
