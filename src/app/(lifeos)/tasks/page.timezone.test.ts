import fs from "node:fs";
import * as React from "react";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const KOLKATA_INSTANT = "2026-12-21T18:30:00Z";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let tasksPageMod: typeof import("./page");
const originalTz = process.env.TZ;

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-tasks-tz-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  (globalThis as typeof globalThis & { React?: typeof React }).React = React;
  tasksPageMod = await import("./page");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };

  await dbMod.db.insert(schemaMod.tasks).values([
    { title: "Due on Kolkata date", dueDate: "2026-12-22", sortOrder: 1 },
    { title: "Due on Los Angeles date", dueDate: "2026-12-21", sortOrder: 2 },
    { title: "Due tomorrow in Kolkata", dueDate: "2026-12-23", sortOrder: 3 },
  ]);
});

afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

afterEach(() => {
  vi.useRealTimers();
});

type ElementLike = {
  props?: Record<string, unknown>;
  children?: unknown;
};

function collectElements(node: unknown, out: ElementLike[] = []): ElementLike[] {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (!node || typeof node !== "object") return out;
  const element = node as ElementLike;
  if (element.props) {
    out.push(element);
    collectElements(element.props.children, out);
  }
  return out;
}

describe("timezone handling around the IST day boundary", () => {
  it("todayISO and tasks due today follow Asia/Kolkata, not a America/Los_Angeles process TZ", async () => {
    process.env.TZ = "America/Los_Angeles";
    vi.useFakeTimers();
    vi.setSystemTime(new Date(KOLKATA_INSTANT));

    const { todayISO } = await import("@/lib/dates");
    const localDate = new Intl.DateTimeFormat("en-CA").format(new Date());
    expect(localDate).toBe("2026-12-21");
    expect(todayISO("America/Los_Angeles")).toBe("2026-12-21");
    expect(todayISO()).toBe("2026-12-22");

    const page = await tasksPageMod.default({
      searchParams: Promise.resolve({ view: "today" }),
    });
    const elements = collectElements(page);
    const section = elements.find(
      (element) => element.props?.title === "Due today",
    );
    expect(section).toBeTruthy();
    expect(String(section?.props?.description)).toContain("22 Dec 2026");

    const dueTodayElements = collectElements(section);
    const collection = dueTodayElements.find(
      (element) => Array.isArray(element.props?.tasks),
    );
    const titles = ((collection?.props?.tasks ?? []) as Array<{ title: string }>).map(
      (task) => task.title,
    );
    expect(titles).toEqual(["Due on Kolkata date"]);

    const overdueSection = elements.find((element) => element.props?.title === "Overdue");
    expect(overdueSection).toBeTruthy();
    const overdueCollection = collectElements(overdueSection).find((element) =>
      Array.isArray(element.props?.tasks),
    );
    const overdueTitles = (
      (overdueCollection?.props?.tasks ?? []) as Array<{ title: string }>
    ).map((task) => task.title);
    expect(overdueTitles).toContain("Due on Los Angeles date");
  });
});
