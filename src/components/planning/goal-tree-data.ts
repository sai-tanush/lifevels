import type { Area, Goal, GoalStatus } from "@/server/db/schema";
import type { GoalProgress, GoalProgressSource } from "@/server/services/goals";
import type { GoalFormGoal } from "./goal-form";
import { goalPeriodLabel } from "./goal-periods";
import { progressValueLabel } from "./goal-progress";

export type GoalTreeNode = {
  id: string;
  title: string;
  status: GoalStatus;
  periodLabel: string;
  pct: number;
  valueLabel: string;
  source: GoalProgressSource;
  sourceMissing: boolean;
  editGoal: GoalFormGoal;
  areaName: string | null;
  areaColor: string | null;
  children: GoalTreeNode[];
};

function fallbackProgress(goal: Goal): GoalProgress {
  return {
    pct: Math.max(0, Math.min(100, goal.manualProgress)),
    value: null,
    target: goal.targetValue ?? null,
    source: "manual",
    childCount: 0,
    taskCount: 0,
    doneTaskCount: 0,
    sourceMissing: false,
  };
}

export function buildGoalTree(
  allGoals: Goal[],
  roots: Goal[],
  progress: Map<string, GoalProgress>,
  areaById: Map<string, Area>,
): GoalTreeNode[] {
  const childrenByParent = new Map<string, Goal[]>();
  for (const goal of allGoals) {
    if (!goal.parentId) continue;
    const list = childrenByParent.get(goal.parentId) ?? [];
    list.push(goal);
    childrenByParent.set(goal.parentId, list);
  }
  for (const list of childrenByParent.values()) {
    list.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.periodStart.localeCompare(b.periodStart),
    );
  }

  const build = (goal: Goal, ancestors: Set<string>): GoalTreeNode => {
    const area = goal.areaId ? areaById.get(goal.areaId) : undefined;
    const p = progress.get(goal.id) ?? fallbackProgress(goal);
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(goal.id);
    const childGoals = (childrenByParent.get(goal.id) ?? []).filter(
      (child) => !nextAncestors.has(child.id),
    );
    return {
      id: goal.id,
      title: goal.title,
      status: goal.status,
      periodLabel: goalPeriodLabel(goal.level, goal.periodStart),
      pct: p.pct,
      valueLabel: progressValueLabel(goal, p),
      source: p.source,
      sourceMissing: p.sourceMissing,
      editGoal: {
        id: goal.id,
        title: goal.title,
        description: goal.description,
        areaId: goal.areaId,
        level: goal.level,
        parentId: goal.parentId,
        periodStart: goal.periodStart,
        periodEnd: goal.periodEnd,
        status: goal.status,
        targetValue: goal.targetValue,
        unit: goal.unit,
        metricSource: goal.metricSource,
        manualProgress: goal.manualProgress,
      },
      areaName: area?.name ?? null,
      areaColor: area?.color ?? null,
      children: childGoals.map((child) => build(child, nextAncestors)),
    };
  };

  const seen = new Set<string>();
  const nodes: GoalTreeNode[] = [];
  for (const root of roots) {
    if (seen.has(root.id)) continue;
    seen.add(root.id);
    nodes.push(build(root, new Set()));
  }
  return nodes;
}
