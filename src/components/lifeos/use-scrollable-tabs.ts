"use client";

import * as React from "react";

/**
 * Keeps the active tab aligned near the leading edge of a horizontal tab row
 * (with a trailing spacer so end tabs can still scroll to the start), while
 * tracking which edges have hidden content for fade masks.
 */
export function useScrollableTabs({
  activeKey,
  navRef,
  activeRef,
}: {
  activeKey: string;
  navRef: React.RefObject<HTMLElement | null>;
  activeRef: React.RefObject<HTMLElement | null>;
}) {
  const tailSpacerRef = React.useRef(0);
  const [tailSpacer, setTailSpacer] = React.useState(0);
  const [scrollRequest, setScrollRequest] = React.useState<{ key: string; target: number } | null>(
    null,
  );
  const [edges, setEdges] = React.useState({ left: false, right: false });

  const updateEdges = React.useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 1;
    const right = max > 1 && el.scrollLeft < max - 1;
    setEdges((current) =>
      current.left === left && current.right === right ? current : { left, right },
    );
  }, [navRef]);

  React.useEffect(() => {
    const nav = navRef.current;
    const el = activeRef.current;
    if (!nav || !el) return;
    const navRect = nav.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const style = window.getComputedStyle(nav);
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const contentLeft = elRect.left - navRect.left + nav.scrollLeft;
    const links = nav.querySelectorAll<HTMLElement>("a");
    const last = links[links.length - 1];
    const naturalRight = last
      ? last.getBoundingClientRect().right - navRect.left + nav.scrollLeft + paddingRight
      : contentLeft + elRect.width + paddingRight;
    const overflows = naturalRight > nav.clientWidth + 1;
    const inset = Math.max(paddingLeft, 16);
    const target = overflows ? Math.max(0, contentLeft - inset) : 0;
    const needed = overflows ? Math.max(0, Math.ceil(target + nav.clientWidth - naturalRight)) : 0;
    if (tailSpacerRef.current !== needed) {
      tailSpacerRef.current = needed;
      setTailSpacer(needed);
    }
    setScrollRequest({ key: activeKey, target });
  }, [activeKey, activeRef, navRef]);

  React.useEffect(() => {
    if (!scrollRequest || scrollRequest.key !== activeKey) return;
    const nav = navRef.current;
    if (!nav) return;
    nav.scrollTo({ left: scrollRequest.target, behavior: "auto" });
  }, [activeKey, navRef, scrollRequest, tailSpacer]);

  React.useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    updateEdges();
    const frame = window.requestAnimationFrame(updateEdges);
    nav.addEventListener("scroll", updateEdges, { passive: true });
    const observer = new ResizeObserver(updateEdges);
    observer.observe(nav);
    return () => {
      window.cancelAnimationFrame(frame);
      nav.removeEventListener("scroll", updateEdges);
      observer.disconnect();
    };
  }, [navRef, updateEdges]);

  const maskImage =
    edges.left && edges.right
      ? "linear-gradient(to right, transparent 0, black 16px, black calc(100% - 16px), transparent 100%)"
      : edges.right
        ? "linear-gradient(to right, black calc(100% - 24px), transparent 100%)"
        : edges.left
          ? "linear-gradient(to right, transparent 0, black 16px)"
          : undefined;

  return { tailSpacer, maskImage };
}
