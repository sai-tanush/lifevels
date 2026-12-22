import path from "node:path";
import { expect, type Page } from "@playwright/test";

export type FindingType =
  | "overflow"
  | "tap-target"
  | "tiny-text"
  | "missing-alt"
  | "unlabeled-control"
  | "axe"
  | "console-error"
  | "failed-request"
  | "http-error"
  | "truncated-text"
  | "duplicate-id"
  | "overlap"
  | "focus"
  | "state";

export type FindingDraft = {
  type: FindingType;
  message: string;
  details?: Record<string, unknown>;
};

export type Finding = FindingDraft & {
  route: string;
  routeSlug: string;
  width: number;
  theme: string;
};

export const AXE_SCRIPT_PATH = path.resolve(
  process.cwd(),
  "node_modules/axe-core/axe.min.js",
);

export function routeSlug(route: string): string {
  const cleaned = route.replace(/^\/+/, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
  return cleaned || "root";
}

/** Injects axe-core into the current document (once). */
export async function injectAxe(page: Page): Promise<void> {
  // tsx/esbuild's keepNames helper can leak into evaluate() functions; define it in the page.
  await page
    .addScriptTag({
      content:
        "globalThis.__name = globalThis.__name || function (fn) { return fn; };",
    })
    .catch(() => {});
  const hasAxe = await page
    .evaluate(() => Boolean((window as unknown as { axe?: unknown }).axe))
    .catch(() => false);
  if (hasAxe) return;
  await page.addScriptTag({ path: AXE_SCRIPT_PATH });
}

type TrackedErrors = {
  consoleErrors: string[];
  failedRequests: string[];
  clear: () => void;
};

/** Collects console errors, page errors and failed or 4xx/5xx requests. */
export function trackPageErrors(page: Page): TrackedErrors {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const location = message.location();
    const where = location.url ? ` (${location.url}:${location.lineNumber})` : "";
    consoleErrors.push(`${message.text()}${where}`);
  });
  page.on("pageerror", (error) => {
    consoleErrors.push(`pageerror: ${error.message}`);
  });
  page.on("requestfailed", (request) => {
    const failure = request.failure();
    if (!failure) return;
    if (/ERR_ABORTED/i.test(failure.errorText)) return;
    failedRequests.push(`${request.method()} ${request.url()} — ${failure.errorText}`);
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    failedRequests.push(
      `${response.status()} ${response.request().method()} ${response.url()}`,
    );
  });

  return {
    consoleErrors,
    failedRequests,
    clear: () => {
      consoleErrors.splice(0, consoleErrors.length);
      failedRequests.splice(0, failedRequests.length);
    },
  };
}

/** Waits until the document, fonts and a short settle window are ready. */
export async function waitForRouteReady(page: Page, theme: string): Promise<void> {
  await page
    .waitForFunction(
      (expectedDark) => document.documentElement.classList.contains("dark") === expectedDark,
      theme === "dark",
      { timeout: 10_000 },
    )
    .catch(() => {});
  await page
    .evaluate(async () => {
      if (document.fonts?.ready) await document.fonts.ready;
    })
    .catch(() => {});
  await page.waitForTimeout(300);
}

/** Runs the DOM checks in the page and returns drafts. */
export async function collectDomFindings(page: Page, viewportWidth: number): Promise<FindingDraft[]> {
  return page.evaluate((width) => {
    type Draft = {
      type: FindingDraft["type"];
      message: string;
      details?: Record<string, unknown>;
    };
    const findings: Draft[] = [];
    const SKIP_TAGS = new Set([
      "SCRIPT",
      "STYLE",
      "NOSCRIPT",
      "TEMPLATE",
      "META",
      "LINK",
      "HEAD",
      "TITLE",
      "TEXTAREA",
      "OPTION",
      "OPTGROUP",
    ]);

    function round(value: number): number {
      return Math.round(value * 10) / 10;
    }

    function snippet(value: string | null | undefined, max = 70): string {
      const text = (value ?? "").replace(/\s+/g, " ").trim();
      return text.length > max ? `${text.slice(0, max - 1)}…` : text;
    }

    function cssPath(el: Element): string {
      const parts: string[] = [];
      let node: Element | null = el;
      while (node && node.nodeType === 1 && node !== document.body && parts.length < 5) {
        let part = node.tagName.toLowerCase();
        const id = node.getAttribute("id");
        if (id) {
          part += `#${id}`;
          parts.unshift(part);
          break;
        }
        const classAttr = node.getAttribute("class");
        if (classAttr) {
          const classes = classAttr.trim().split(/\s+/).filter(Boolean).slice(0, 3);
          if (classes.length > 0) {
            try {
              part += `.${classes.map((item) => CSS.escape(item)).join(".")}`;
            } catch {
              // ignore unescapable class names
            }
          }
        }
        const parent = node.parentElement;
        if (parent) {
          const sameTag = Array.from(parent.children).filter(
            (child) => child.tagName === node!.tagName,
          );
          if (sameTag.length > 1) {
            part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
          }
        }
        parts.unshift(part);
        node = node.parentElement;
      }
      return parts.join(" > ");
    }

    function isVisible(el: Element): boolean {
      if (SKIP_TAGS.has(el.tagName)) return false;
      if (el.closest(".sr-only")) return false;
      if (el.closest("[hidden]")) return false;
      const style = getComputedStyle(el);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.visibility === "collapse"
      ) {
        return false;
      }
      if (Number.parseFloat(style.opacity || "1") === 0) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 && rect.height <= 1) return false;
      if (rect.width < 0.5 || rect.height < 0.5) return false;
      return true;
    }

    function effectiveBox(el: Element): { width: number; height: number } {
      const rect = el.getBoundingClientRect();
      let left = rect.left;
      let top = rect.top;
      let right = rect.right;
      let bottom = rect.bottom;
      for (const pseudo of ["::before", "::after"]) {
        const style = getComputedStyle(el, pseudo);
        if (!style) continue;
        if (style.display === "none") continue;
        if (!style.content || style.content === "none" || style.content === "normal") continue;
        if (style.position !== "absolute" && style.position !== "fixed") continue;
        const parsePx = (value: string) =>
          value.endsWith("px") ? Number.parseFloat(value) : Number.NaN;
        const pl = parsePx(style.left);
        const pr = parsePx(style.right);
        const pt = parsePx(style.top);
        const pb = parsePx(style.bottom);
        if (![pl, pr, pt, pb].every(Number.isFinite)) continue;
        const pLeft = rect.left + pl;
        const pRight = rect.right - pr;
        const pTop = rect.top + pt;
        const pBottom = rect.bottom - pb;
        if (pRight <= pLeft || pBottom <= pTop) continue;
        left = Math.min(left, pLeft);
        right = Math.max(right, pRight);
        top = Math.min(top, pTop);
        bottom = Math.max(bottom, pBottom);
      }
      return { width: right - left, height: bottom - top };
    }

    function textNodeParents(): Element[] {
      const seen = new Set<Element>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (!node.data || !node.data.trim()) continue;
        const parent = node.parentElement;
        if (!parent || SKIP_TAGS.has(parent.tagName)) continue;
        seen.add(parent);
      }
      return [...seen];
    }

    // 1. Horizontal overflow
    const scrollWidth = Math.max(
      document.documentElement.scrollWidth,
      document.body?.scrollWidth ?? 0,
    );
    const innerWidth = window.innerWidth;
    if (scrollWidth > innerWidth + 1) {
      const offenders: Array<Record<string, unknown>> = [];
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        if (!isVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.right <= innerWidth + 1 && rect.left >= -1) continue;
        let clipped = false;
        let p = el.parentElement;
        while (p && p !== document.body) {
          const ps = getComputedStyle(p);
          if (/(auto|scroll|hidden|clip)/.test(ps.overflowX)) {
            const pr = p.getBoundingClientRect();
            if (pr.right <= innerWidth + 1 && pr.left >= -1) {
              clipped = true;
              break;
            }
          }
          p = p.parentElement;
        }
        if (clipped) continue;
        offenders.push({
          tag: el.tagName.toLowerCase(),
          selector: cssPath(el),
          left: round(rect.left),
          right: round(rect.right),
          width: round(rect.width),
          text: snippet(el.textContent),
        });
        if (offenders.length >= 40) break;
      }
      offenders.sort(
        (a, b) => Number(b.right ?? 0) - Number(a.right ?? 0),
      );
      findings.push({
        type: "overflow",
        message: `Horizontal overflow: scrollWidth ${scrollWidth}px > viewport ${innerWidth}px`,
        details: {
          scrollWidth,
          innerWidth,
          offenders: offenders.slice(0, 10),
          offenderCount: offenders.length,
        },
      });
    }

    // 2. Tap targets on mobile / tablet widths
    if (width <= 768) {
      const interactive = document.querySelectorAll(
        "button, a[href], input, select, textarea, [role='button'], [role='tab']",
      );
      for (const el of Array.from(interactive)) {
        if (!isVisible(el)) continue;
        if (el instanceof HTMLInputElement && el.type === "hidden") continue;

        let box = el.getBoundingClientRect();
        if (el.tagName === "A") {
          const style = getComputedStyle(el);
          if (style.display === "inline") continue;
          const isButtonLike =
            el.getAttribute("data-slot") === "button" || el.getAttribute("role") === "button";
          const bg = style.backgroundColor;
          const transparent = bg === "rgba(0, 0, 0, 0)" || bg === "transparent";
          const borderWidth =
            Number.parseFloat(style.borderTopWidth || "0") +
            Number.parseFloat(style.borderBottomWidth || "0") +
            Number.parseFloat(style.borderLeftWidth || "0") +
            Number.parseFloat(style.borderRightWidth || "0");
          const hasBox = !transparent || borderWidth > 0;
          const text = (el.textContent ?? "").trim();
          if (!isButtonLike && !hasBox && text.length > 0 && box.height < 32) {
            continue;
          }
        }
        if (
          el instanceof HTMLInputElement &&
          (el.type === "checkbox" || el.type === "radio")
        ) {
          const label =
            (el.labels && el.labels.length > 0 ? el.labels[0] : el.closest("label")) ?? null;
          if (label) {
            const labelRect = label.getBoundingClientRect();
            if (labelRect.width > 0 && labelRect.height > 0) box = labelRect;
          }
        }
        const hitBox = effectiveBox(el);
        const targetWidth = Math.max(box.width, hitBox.width);
        const targetHeight = Math.max(box.height, hitBox.height);
        if (targetWidth < 43.5 || targetHeight < 43.5) {
          findings.push({
            type: "tap-target",
            message: `${el.tagName.toLowerCase()} is ${Math.round(targetWidth)}×${Math.round(targetHeight)}px (min 44×44px)${snippet(el.textContent) ? `: “${snippet(el.textContent, 40)}”` : ""}`,
            details: {
              tag: el.tagName.toLowerCase(),
              width: round(targetWidth),
              height: round(targetHeight),
              selector: cssPath(el),
              text: snippet(el.textContent),
              ariaLabel: el.getAttribute("aria-label"),
              className: (el.getAttribute("class") ?? "").slice(0, 240),
            },
          });
        }
      }
    }

    // 3. Tiny text
    const tinySeen = new Set<Element>();
    for (const el of textNodeParents()) {
      if (!isVisible(el) || tinySeen.has(el)) continue;
      const size = Number.parseFloat(getComputedStyle(el).fontSize || "0");
      if (size > 0 && size < 10.95) {
        tinySeen.add(el);
        findings.push({
          type: "tiny-text",
          message: `Font size ${round(size)}px is below 11px: “${snippet(el.textContent)}”`,
          details: {
            fontSize: round(size),
            selector: cssPath(el),
            text: snippet(el.textContent),
          },
        });
      }
    }

    // 4. Images without alt
    for (const img of Array.from(document.querySelectorAll("img"))) {
      if (!isVisible(img)) continue;
      if (!img.hasAttribute("alt")) {
        findings.push({
          type: "missing-alt",
          message: `Image is missing an alt attribute (${snippet(img.getAttribute("src"), 50)})`,
          details: {
            src: snippet(img.getAttribute("src"), 120),
            selector: cssPath(img),
          },
        });
      }
    }

    // 5. Form controls without an accessible name
    function accessibleName(el: Element): string {
      const labelledBy = el.getAttribute("aria-labelledby");
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? "")
          .join(" ")
          .trim();
        if (text) return text;
      }
      const ariaLabel = el.getAttribute("aria-label")?.trim();
      if (ariaLabel) return ariaLabel;
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      ) {
        if (el.labels && el.labels.length > 0) {
          const text = Array.from(el.labels)
            .map((label) => label.textContent ?? "")
            .join(" ")
            .trim();
          if (text) return text;
        }
      }
      const id = el.getAttribute("id");
      if (id) {
        try {
          const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
          if (label?.textContent?.trim()) return label.textContent.trim();
        } catch {
          // ignore invalid selector
        }
      }
      const title = el.getAttribute("title")?.trim();
      if (title) return title;
      return "";
    }

    for (const el of Array.from(
      document.querySelectorAll("input:not([type='hidden']), select, textarea"),
    )) {
      if (!isVisible(el)) continue;
      if (
        el instanceof HTMLInputElement &&
        ["submit", "button", "reset"].includes(el.type) &&
        (el.value?.trim() || el.getAttribute("aria-label")?.trim())
      ) {
        continue;
      }
      if (!accessibleName(el)) {
        findings.push({
          type: "unlabeled-control",
          message: `${el.tagName.toLowerCase()}${el.getAttribute("type") ? `[type=${el.getAttribute("type")}]` : ""} has no accessible name`,
          details: {
            tag: el.tagName.toLowerCase(),
            type: el.getAttribute("type"),
            name: el.getAttribute("name"),
            id: el.getAttribute("id"),
            placeholder: el.getAttribute("placeholder"),
            selector: cssPath(el),
          },
        });
      }
    }

    // 6. Unintentionally truncated text
    const truncNodes = new Set<Element>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const textNode = walker.currentNode as Text;
      if (!textNode.data || !textNode.data.trim()) continue;
      const parent = textNode.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName) || !isVisible(parent)) continue;
      let rangeRect: DOMRect;
      try {
        const range = document.createRange();
        range.selectNodeContents(textNode);
        rangeRect = range.getBoundingClientRect();
      } catch {
        continue;
      }
      if (rangeRect.width < 1) continue;
      let ancestor: Element | null = parent;
      while (ancestor && ancestor !== document.documentElement) {
        const style = getComputedStyle(ancestor);
        const clipsX = style.overflowX === "hidden" || style.overflowX === "clip";
        if (clipsX && style.textOverflow !== "ellipsis") {
          const rect = ancestor.getBoundingClientRect();
          if (
            (rangeRect.right > rect.right + 1 || rangeRect.left < rect.left - 1) &&
            ancestor.scrollWidth > ancestor.clientWidth + 1
          ) {
            truncNodes.add(ancestor);
            break;
          }
        }
        ancestor = ancestor.parentElement;
      }
    }
    for (const el of truncNodes) {
      findings.push({
        type: "truncated-text",
        message: `Text is clipped without an ellipsis (${el.scrollWidth}px > ${el.clientWidth}px): “${snippet(el.textContent)}”`,
        details: {
          selector: cssPath(el),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          text: snippet(el.textContent, 120),
          className: (el.getAttribute("class") ?? "").slice(0, 240),
        },
      });
    }

    // 7. Duplicated ids
    const idMap = new Map<string, Element[]>();
    for (const el of Array.from(document.querySelectorAll("[id]"))) {
      const id = el.getAttribute("id");
      if (!id) continue;
      const list = idMap.get(id) ?? [];
      list.push(el);
      idMap.set(id, list);
    }
    for (const [id, elements] of idMap) {
      if (elements.length < 2) continue;
      findings.push({
        type: "duplicate-id",
        message: `Duplicate id "${id}" appears ${elements.length} times`,
        details: {
          id,
          count: elements.length,
          elements: elements.map((el) => ({
            tag: el.tagName.toLowerCase(),
            selector: cssPath(el),
          })),
        },
      });
    }

    return findings;
  }, viewportWidth);
}

/** Runs axe-core in the page and returns serious/critical violations. */
export async function collectAxeFindings(page: Page): Promise<FindingDraft[]> {
  return page.evaluate(async () => {
    type AxeNode = {
      target: unknown[];
      html: string;
      failureSummary?: string;
    };
    type AxeViolation = {
      id: string;
      impact: string | null;
      help: string;
      description: string;
      nodes: AxeNode[];
    };
    type AxeWindow = {
      axe?: {
        run: (context: Document, options?: unknown) => Promise<{ violations: AxeViolation[] }>;
      };
    };
    const axe = (window as unknown as AxeWindow).axe;
    if (!axe) {
      return [
        {
          type: "axe" as const,
          message: "axe-core failed to load",
          details: {},
        },
      ];
    }
    const results = await axe.run(document, { resultTypes: ["violations"] });
    return results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => ({
        type: "axe" as const,
        message: `${violation.impact}: ${violation.help} (${violation.nodes.length} node${violation.nodes.length === 1 ? "" : "s"})`,
        details: {
          id: violation.id,
          impact: violation.impact,
          help: violation.help,
          description: violation.description,
          nodeCount: violation.nodes.length,
          nodes: violation.nodes.slice(0, 15).map((node) => ({
            target: node.target.map((item) =>
              Array.isArray(item) ? item.join(" ") : String(item),
            ),
            html: node.html.slice(0, 300),
            failureSummary: node.failureSummary?.slice(0, 400),
          })),
        },
      }));
  });
}

/** Runs all browser-side checks for one route/width/theme combo. */
export async function runPageChecks(
  page: Page,
  options: { route: string; width: number; theme: string },
): Promise<FindingDraft[]> {
  await injectAxe(page);
  const [domFindings, axeFindings] = await Promise.all([
    collectDomFindings(page, options.width),
    collectAxeFindings(page),
  ]);
  return [...domFindings, ...axeFindings];
}

/** Convenience assertion helper used by the e2e guard spec. */
export function assertNoRegressions(
  findings: FindingDraft[],
  context: string,
): void {
  const overflow = findings.filter((finding) => finding.type === "overflow");
  const axe = findings.filter((finding) => finding.type === "axe");
  const consoleErrors = findings.filter((finding) => finding.type === "console-error");
  expect(overflow, `${context}: horizontal overflow`).toEqual([]);
  expect(axe, `${context}: axe serious/critical`).toEqual([]);
  expect(consoleErrors, `${context}: console errors`).toEqual([]);
}


/** Captures up to a capped full-page height with fixed bars at the bottom. */
export async function captureScreenshot(
  page: Page,
  filePath: string,
  options: { maxHeight?: number; fullPage?: boolean } = {},
): Promise<void> {
  if (options.fullPage === false) {
    await page.screenshot({
      path: filePath,
      fullPage: false,
      animations: "disabled",
    });
    return;
  }
  const maxHeight = options.maxHeight ?? 2400;
  const originalViewport = page.viewportSize();
  if (!originalViewport) {
    await page.screenshot({ path: filePath, fullPage: true, animations: "disabled" });
    return;
  }
  const docHeight = await page.evaluate(() =>
    Math.ceil(
      Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
        window.innerHeight,
      ),
    ),
  );
  const targetHeight = Math.max(1, Math.min(docHeight, maxHeight));
  try {
    if (targetHeight !== originalViewport.height) {
      await page.setViewportSize({ width: originalViewport.width, height: targetHeight });
      await page.waitForTimeout(160);
    }
    await page.screenshot({
      path: filePath,
      fullPage: false,
      animations: "disabled",
    });
  } finally {
    if (targetHeight !== originalViewport.height) {
      await page.setViewportSize(originalViewport);
      await page.waitForTimeout(90);
    }
  }
}
