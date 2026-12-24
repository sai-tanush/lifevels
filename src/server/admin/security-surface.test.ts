import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(process.cwd(), "src");

function walk(dir: string, filter: (file: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const child = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(child, filter));
    else if (filter(child)) files.push(child);
  }
  return files;
}

function relative(file: string): string {
  return path.relative(process.cwd(), file);
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

type FunctionBlock = { name: string; body: string; exported: boolean; async: boolean };

/** Parses top-level function declarations and const arrow functions with balanced braces. */
function functionBlocks(rawSource: string): FunctionBlock[] {
  const source = stripComments(rawSource);
  const blocks: FunctionBlock[] = [];
  const declaration = /(export\s+)?(async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = declaration.exec(source))) {
    const openParen = match.index + match[0].length - 1;
    let parenDepth = 0;
    let cursor = openParen;
    for (; cursor < source.length; cursor += 1) {
      if (source[cursor] === "(") parenDepth += 1;
      else if (source[cursor] === ")") {
        parenDepth -= 1;
        if (parenDepth === 0) break;
      }
    }
    const braceStart = source.indexOf("{", cursor);
    if (braceStart === -1) continue;
    let depth = 0;
    let end = braceStart;
    for (; end < source.length; end += 1) {
      if (source[end] === "{") depth += 1;
      else if (source[end] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    blocks.push({
      name: match[3],
      body: source.slice(braceStart, end + 1),
      exported: Boolean(match[1]),
      async: Boolean(match[2]),
    });
  }
  const arrow =
    /(export\s+)?(const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(async\s*)?\([^)]*\)\s*(?::[^=]+)?=>\s*\{/g;
  while ((match = arrow.exec(source))) {
    const braceStart = match.index + match[0].length - 1;
    let depth = 0;
    let end = braceStart;
    for (; end < source.length; end += 1) {
      if (source[end] === "{") depth += 1;
      else if (source[end] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    blocks.push({
      name: match[3],
      body: source.slice(braceStart, end + 1),
      exported: Boolean(match[1]),
      async: Boolean(match[4]),
    });
  }
  return blocks;
}

function mentionsWord(body: string, word: string): boolean {
  return new RegExp(`\\b${word}\\b`).test(body);
}

function guardedNames(blocks: FunctionBlock[], marker: string): Set<string> {
  const guarded = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const block of blocks) {
      if (guarded.has(block.name)) continue;
      if (mentionsWord(block.body, marker)) {
        guarded.add(block.name);
        changed = true;
        continue;
      }
      for (const name of guarded) {
        if (mentionsWord(block.body, name)) {
          guarded.add(block.name);
          changed = true;
          break;
        }
      }
    }
  }
  return guarded;
}

function assertEveryExportedAsyncIsGuarded(file: string, marker: string): void {
  const source = fs.readFileSync(file, "utf8");
  const blocks = functionBlocks(source);
  const guarded = guardedNames(blocks, marker);
  const exportedAsync = blocks.filter((block) => block.exported && block.async);
  expect(exportedAsync.length, `${relative(file)} exports an async action`).toBeGreaterThan(0);
  for (const block of exportedAsync) {
    expect(
      guarded.has(block.name),
      `${relative(file)}: exported async ${block.name}() must call ${marker} (directly or through a local guard helper)`,
    ).toBe(true);
  }
}

describe("admin guard surface", () => {
  it("every admin page calls requireSuperAdmin and the admin layout guards too", () => {
    const pages = walk(path.join(ROOT, "app", "(admin)", "admin"), (file) =>
      file.endsWith(`${path.sep}page.tsx`),
    );
    expect(pages.length).toBeGreaterThanOrEqual(9);
    for (const page of pages) {
      const source = fs.readFileSync(page, "utf8");
      expect(source, `${relative(page)} must call requireSuperAdmin()`).toContain(
        "requireSuperAdmin(",
      );
    }
    const layout = path.join(ROOT, "app", "(admin)", "layout.tsx");
    expect(fs.readFileSync(layout, "utf8")).toContain("requireSuperAdmin(");
  });

  it("every /api/admin route handler calls requireAdminRoute", () => {
    const routes = walk(path.join(ROOT, "app", "api", "admin"), (file) =>
      file.endsWith(`${path.sep}route.ts`),
    );
    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect(
        fs.readFileSync(route, "utf8"),
        `${relative(route)} must call requireAdminRoute()`,
      ).toContain("requireAdminRoute(");
      assertEveryExportedAsyncIsGuarded(route, "requireAdminRoute");
    }
  });

  it('every admin "use server" action guards every exported async function', () => {
    const files = new Set<string>();
    for (const file of walk(
      path.join(ROOT, "server", "admin"),
      (candidate) => candidate.endsWith(".ts") && !candidate.endsWith(".test.ts"),
    )) {
      if (/^["']use server["']/.test(fs.readFileSync(file, "utf8").trimStart())) files.add(file);
    }
    for (const file of walk(
      path.join(ROOT, "app", "(admin)"),
      (candidate) => candidate.endsWith(".ts") && !candidate.endsWith(".test.ts"),
    )) {
      const source = fs.readFileSync(file, "utf8").trimStart();
      if (/^["']use server["']/.test(source)) files.add(file);
    }
    const reauth = path.join(ROOT, "server", "actions", "admin-reauth.ts");
    if (fs.existsSync(reauth)) files.add(reauth);

    expect(files.size).toBeGreaterThanOrEqual(6);
    for (const file of files) assertEveryExportedAsyncIsGuarded(file, "assertSuperAdminAction");
  });
});
