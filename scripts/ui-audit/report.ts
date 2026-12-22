import fs from "node:fs";
import path from "node:path";
import type { Finding, FindingType } from "./checks";

const TYPE_ORDER: FindingType[] = [
  "overflow",
  "tap-target",
  "tiny-text",
  "missing-alt",
  "unlabeled-control",
  "axe",
  "console-error",
  "failed-request",
  "http-error",
  "truncated-text",
  "duplicate-id",
  "overlap",
  "focus",
  "state",
];

const SHORT_LABEL: Record<FindingType, string> = {
  overflow: "overflow",
  "tap-target": "tap",
  "tiny-text": "tiny",
  "missing-alt": "alt",
  "unlabeled-control": "label",
  axe: "axe",
  "console-error": "console",
  "failed-request": "req",
  "http-error": "http",
  "truncated-text": "trunc",
  "duplicate-id": "dup-id",
  overlap: "overlap",
  focus: "focus",
  state: "state",
};

export type AuditReportInput = {
  outDir: string;
  dbPath: string;
  routes: string[];
  widths: number[];
  themes: string[];
  findings: Finding[];
};

export type AuditSummary = {
  total: number;
  byType: Record<string, number>;
  byRoute: Array<{
    route: string;
    total: number;
    byType: Record<string, number>;
  }>;
};

function countByType(findings: Finding[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const type of TYPE_ORDER) counts[type] = 0;
  for (const finding of findings) {
    counts[finding.type] = (counts[finding.type] ?? 0) + 1;
  }
  return counts;
}

export function summarizeAudit(findings: Finding[], routes: string[]): AuditSummary {
  const byType = countByType(findings);
  const routeCounts = new Map<string, Finding[]>();
  for (const route of routes) routeCounts.set(route, []);
  for (const finding of findings) {
    const list = routeCounts.get(finding.route) ?? [];
    list.push(finding);
    routeCounts.set(finding.route, list);
  }
  const byRoute = [...routeCounts.entries()]
    .map(([route, routeFindings]) => ({
      route,
      total: routeFindings.length,
      byType: countByType(routeFindings),
    }))
    .sort((a, b) => b.total - a.total || a.route.localeCompare(b.route));
  return { total: findings.length, byType, byRoute };
}

export function writeAuditOutput(input: AuditReportInput): AuditSummary {
  fs.mkdirSync(input.outDir, { recursive: true });
  const summary = summarizeAudit(input.findings, input.routes);
  const generatedAt = new Date().toISOString();

  const json = {
    generatedAt,
    db: input.dbPath,
    routes: input.routes,
    widths: input.widths,
    themes: input.themes,
    summary: {
      total: summary.total,
      byType: summary.byType,
      byRoute: summary.byRoute,
    },
    findings: input.findings,
  };
  fs.writeFileSync(
    path.join(input.outDir, "findings.json"),
    `${JSON.stringify(json, null, 2)}\n`,
  );

  const activeTypes: FindingType[] = TYPE_ORDER.filter(
    (type) => (summary.byType[type] ?? 0) > 0,
  );
  const columns: FindingType[] = activeTypes.length > 0 ? activeTypes : ["overflow"];
  const header = [
    "| Route | Total |",
    ...columns.map((type) => ` ${SHORT_LABEL[type]} |`),
  ].join(" ");
  const divider = ["| --- | ---: |", ...columns.map(() => " ---: |")].join("");

  const lines: string[] = [];
  lines.push("# UI audit report");
  lines.push("");
  lines.push(`- Database: \`${input.dbPath}\``);
  lines.push(`- Generated: ${generatedAt}`);
  lines.push(
    `- Coverage: ${input.routes.length} routes × ${input.widths.join(", ")}px × ${input.themes.join(", ")}`,
  );
  lines.push(`- Total findings: **${summary.total}**`);
  lines.push("");
  lines.push("## By type");
  lines.push("");
  lines.push("| Type | Findings |");
  lines.push("| --- | ---: |");
  for (const type of TYPE_ORDER) {
    lines.push(`| ${type} | ${summary.byType[type] ?? 0} |`);
  }
  lines.push("");
  lines.push("## Counts per route (worst first)");
  lines.push("");
  lines.push(header);
  lines.push(divider);
  for (const row of summary.byRoute) {
    lines.push(
      `| \`${row.route}\` | ${row.total} | ${columns
        .map((type) => `${row.byType[type] ?? 0} |`)
        .join(" ")}`,
    );
  }
  lines.push("");
  lines.push("## Findings by route");
  lines.push("");

  const grouped = new Map<string, Finding[]>();
  for (const route of input.routes) grouped.set(route, []);
  for (const finding of input.findings) {
    const list = grouped.get(finding.route) ?? [];
    list.push(finding);
    grouped.set(finding.route, list);
  }
  const sortedRoutes = [...grouped.entries()].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]),
  );
  for (const [route, routeFindings] of sortedRoutes) {
    if (routeFindings.length === 0) continue;
    lines.push(`### \`${route}\` (${routeFindings.length})`);
    lines.push("");
    const sorted = [...routeFindings].sort(
      (a, b) =>
        TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) ||
        a.width - b.width ||
        a.theme.localeCompare(b.theme) ||
        a.message.localeCompare(b.message),
    );
    const seen = new Set<string>();
    for (const finding of sorted) {
      const key = `${finding.type}|${finding.width}|${finding.theme}|${finding.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const repeated = sorted.filter(
        (item) =>
          item.type === finding.type &&
          item.width === finding.width &&
          item.theme === finding.theme &&
          item.message === finding.message,
      ).length;
      const count = repeated > 1 ? ` ×${repeated}` : "";
      lines.push(
        `- [${finding.width}px ${finding.theme}] **${finding.type}**${count} — ${finding.message}`,
      );
    }
    lines.push("");
  }

  fs.writeFileSync(path.join(input.outDir, "REPORT.md"), `${lines.join("\n")}\n`);
  return summary;
}
