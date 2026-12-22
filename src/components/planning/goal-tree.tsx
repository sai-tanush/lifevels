"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { areaColorVar } from "@/lib/area-colors";
import { cn } from "@/lib/utils";
import {
  GoalSourceWarning,
  type GoalAreaOption,
  type GoalParentOption,
  type MetricOption,
} from "./goal-form";
import type { GoalTreeNode } from "./goal-tree-data";

export type GoalTreeFormContext = {
  areas: GoalAreaOption[];
  parents: GoalParentOption[];
  metricSources: MetricOption[];
};

function statusHint(status: GoalTreeNode["status"]): string | null {
  if (status === "completed") return "Completed";
  if (status === "paused") return "Paused";
  if (status === "archived") return "Archived";
  return null;
}

const SOURCE_LABELS: Record<GoalTreeNode["source"], string> = {
  metric: "Metric",
  rollup: "Roll-up",
  manual: "Manual",
};

function GoalTreeRows({
  nodes,
  depth,
  defaultOpenDepth,
  formContext,
}: {
  nodes: GoalTreeNode[];
  depth: number;
  defaultOpenDepth: number;
  formContext?: GoalTreeFormContext;
}) {
  return (
    <div className={cn(depth > 0 && "ml-4 border-l border-border pl-3 md:ml-5 md:pl-4")}>
      <ul>
        {nodes.map((node) => (
          <GoalTreeRow
            key={node.id}
            node={node}
            depth={depth}
            defaultOpenDepth={defaultOpenDepth}
            formContext={formContext}
          />
        ))}
      </ul>
    </div>
  );
}

function GoalTreeRow({
  node,
  depth,
  defaultOpenDepth,
  formContext,
}: {
  node: GoalTreeNode;
  depth: number;
  defaultOpenDepth: number;
  formContext?: GoalTreeFormContext;
}) {
  const hasChildren = node.children.length > 0;
  const [open, setOpen] = React.useState(depth < defaultOpenDepth);
  const hint = statusHint(node.status);
  const color = node.areaColor ? areaColorVar(node.areaColor) : "var(--accent)";

  return (
    <li className="motion-row motion-row-enter grid grid-rows-[1fr] border-b border-border last:border-b-0">
      <div className="min-h-0 overflow-hidden">
      <div className="flex items-start gap-1">
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label={open ? `Collapse ${node.title}` : `Expand ${node.title}`}
            className="-ml-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
          >
            <ChevronRight
              className={cn(
                "h-4 w-4 transition-transform duration-150 ease-out",
                open && "rotate-90",
              )}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        ) : (
          <span className="h-11 w-5 shrink-0 lg:h-8 md:w-4" aria-hidden="true" />
        )}

        <Link
          href={`/goals/${node.id}`}
          className="group/row -mx-1 min-w-0 flex-1 rounded-md px-2 py-2.5 transition-colors duration-150 ease-out hover:bg-bg-subtle"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-[14px] font-medium leading-snug text-text">
                {node.title}
              </span>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-text-muted">
                <span className="tabular-nums">{node.periodLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{SOURCE_LABELS[node.source]}</span>
                {hint ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={cn(hint === "Completed" && "text-success")}>{hint}</span>
                  </>
                ) : null}
                {depth === 0 && node.areaName ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      {node.areaName}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
            <span className="shrink-0 whitespace-nowrap pt-0.5 text-right text-[12px] tabular-nums text-text-muted">
              {node.valueLabel}
            </span>
          </div>
          <ProgressBar
            value={node.pct}
            max={100}
            hideLabel
            size="thin"
            label={node.title}
            color={color}
            className="mt-2 w-full"
          />
        </Link>
      </div>
      {node.sourceMissing && formContext ? (
        <div className="mb-2 ml-8 md:ml-7">
          <GoalSourceWarning
            goal={node.editGoal}
            areas={formContext.areas}
            parents={formContext.parents}
            metricSources={formContext.metricSources}
          />
        </div>
      ) : null}
      {hasChildren && open ? (
        <GoalTreeRows
          nodes={node.children}
          depth={depth + 1}
          defaultOpenDepth={defaultOpenDepth}
          formContext={formContext}
        />
      ) : null}
      </div>
    </li>
  );
}

export function GoalTree({
  nodes,
  defaultOpenDepth = 1,
  formContext,
}: {
  nodes: GoalTreeNode[];
  defaultOpenDepth?: number;
  formContext?: GoalTreeFormContext;
}) {
  if (nodes.length === 0) return null;
  return (
    <GoalTreeRows
      nodes={nodes}
      depth={0}
      defaultOpenDepth={defaultOpenDepth}
      formContext={formContext}
    />
  );
}
