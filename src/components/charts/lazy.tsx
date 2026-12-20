"use client";

import dynamic from "next/dynamic";
import { ChartSkeleton } from "./chart-skeleton";

function ChartFallback() {
  return <ChartSkeleton className="h-[180px] md:h-[220px]" />;
}

export const LineTrendChart = dynamic(
  () => import("./line-trend-chart").then((mod) => mod.LineTrendChart),
  { ssr: false, loading: ChartFallback },
);

export const SimpleBarChart = dynamic(
  () => import("./bar-chart").then((mod) => mod.SimpleBarChart),
  { ssr: false, loading: ChartFallback },
);

export const StackedBarChart = dynamic(
  () => import("./bar-chart").then((mod) => mod.StackedBarChart),
  { ssr: false, loading: ChartFallback },
);

export const StackedAreaChart = dynamic(
  () => import("./learning-charts").then((mod) => mod.StackedAreaChart),
  { ssr: false, loading: ChartFallback },
);

export const CashflowBarChart = dynamic(
  () => import("./managed-charts").then((mod) => mod.CashflowBarChart),
  { ssr: false, loading: ChartFallback },
);

export const NetWorthChart = dynamic(
  () => import("./managed-charts").then((mod) => mod.NetWorthChart),
  { ssr: false, loading: ChartFallback },
);

export const GymXpChart = dynamic(
  () => import("./managed-charts").then((mod) => mod.GymXpChart),
  { ssr: false, loading: ChartFallback },
);

export const SleepMoodScatter = dynamic(
  () => import("./scatter-chart").then((mod) => mod.SleepMoodScatter),
  { ssr: false, loading: ChartFallback },
);

export const LifeBalanceRadar = dynamic(
  () => import("./radar-chart").then((mod) => mod.LifeBalanceRadar),
  { ssr: false, loading: ChartFallback },
);

export const CategoryDonutChart = dynamic(
  () => import("@/components/finance/charts").then((mod) => mod.CategoryDonutChart),
  { ssr: false, loading: ChartFallback },
);

export const VolumeByMuscleChart = dynamic(
  () => import("@/app/(lifeos)/analytics/gym-charts").then((mod) => mod.VolumeByMuscleChart),
  { ssr: false, loading: ChartFallback },
);

export const SessionsPerWeekChart = dynamic(
  () => import("@/app/(lifeos)/analytics/gym-charts").then((mod) => mod.SessionsPerWeekChart),
  { ssr: false, loading: ChartFallback },
);
