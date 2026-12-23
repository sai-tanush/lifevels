import fs from "node:fs";
import path from "node:path";
import { checkEnv, type EnvIssue } from "@/lib/env";

export type EnvIssueLevel = EnvIssue["level"];

export type EnvCheckSummary = {
  errors: number;
  warnings: number;
  infos: number;
  ok: boolean;
  issues: Array<{ level: EnvIssueLevel; message: string }>;
};

export type RuntimeOverview = {
  appVersion: string;
  nodeVersion: string;
  uptimeSeconds: number;
  env: EnvCheckSummary;
};

export const ENV_MESSAGE_MAX_LENGTH = 240;

/**
 * Removes environment values (URLs, email addresses and quoted values) from a
 * checkEnv message before showing it on the admin page.
 */
export function sanitizeEnvIssueMessage(message: string): string {
  return message
    .replace(/https?:\/\/[^\s)"']+/gi, "[url]")
    .replace(/[^\s"'<>]+@[^\s"'<>]+\.[^\s"'<>]+/g, "[email]")
    .replace(/\(got "[^"]*"\)/gi, "(got [value])")
    .replace(/(:\s*)"[^"]*"/g, "$1[value]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[redacted]")
    .slice(0, ENV_MESSAGE_MAX_LENGTH);
}

export function getEnvCheckSummary(
  env: Record<string, string | undefined> = process.env,
): EnvCheckSummary {
  const issues = checkEnv(env).map((issue) => ({
    level: issue.level,
    message: sanitizeEnvIssueMessage(issue.message),
  }));
  const errors = issues.filter((issue) => issue.level === "error").length;
  const warnings = issues.filter((issue) => issue.level === "warning").length;
  const infos = issues.filter((issue) => issue.level === "info").length;
  return { errors, warnings, infos, ok: errors === 0, issues };
}

function readAppVersion(): string {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === "string" && parsed.version ? parsed.version : "unknown";
  } catch {
    return "unknown";
  }
}

/** Version, runtime process facts and a secret-free env check summary. */
export function getRuntimeOverview(): RuntimeOverview {
  return {
    appVersion: readAppVersion(),
    nodeVersion: process.version,
    uptimeSeconds: Math.floor(process.uptime()),
    env: getEnvCheckSummary(process.env),
  };
}
