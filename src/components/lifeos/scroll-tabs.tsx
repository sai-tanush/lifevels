"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type ScrollTabItem = {
  key: string;
  label: React.ReactNode;
  href: string;
  meta?: React.ReactNode;
};

/**
 * Single-row horizontally scrollable tabs for mobile. The scrollbar stays hidden,
 * a left fade appears only once the row is scrolled (`scrollLeft > 0`), a right fade
 * only while content remains off-screen to the right, and the active tab is scrolled
 * into view. Exported for reuse by any horizontal tab/segmented row.
 */
export function ScrollTabs({
  items,
  activeKey,
  ariaLabel,
  className,
}: {
  items: ScrollTabItem[];
  activeKey: string;
  ariaLabel: string;
  className?: string;
}) {
  const scrollerRef = React.useRef<HTMLElement>(null);
  const [edges, setEdges] = React.useState({ left: false, right: false });

  const updateEdges = React.useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 1;
    const right = max > 1 && el.scrollLeft < max - 1;
    setEdges((current) =>
      current.left === left && current.right === right ? current : { left, right },
    );
  }, []);

  React.useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const active = el.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) {
      const elRect = el.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const isVisible = activeRect.left >= elRect.left && activeRect.right <= elRect.right;
      if (!isVisible) {
        const target =
          el.scrollLeft + (activeRect.left - elRect.left) - (el.clientWidth - activeRect.width) / 2;
        el.scrollTo({ left: Math.max(0, target), behavior: "auto" });
      }
    }
    updateEdges();
    const frame = window.requestAnimationFrame(updateEdges);
    return () => window.cancelAnimationFrame(frame);
  }, [activeKey, items.length, updateEdges]);

  React.useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateEdges();
    el.addEventListener("scroll", updateEdges, { passive: true });
    const observer = new ResizeObserver(updateEdges);
    observer.observe(el);
    const frame = window.requestAnimationFrame(updateEdges);
    return () => {
      window.cancelAnimationFrame(frame);
      el.removeEventListener("scroll", updateEdges);
      observer.disconnect();
    };
  }, [items.length, updateEdges]);

  const maskImage =
    edges.left && edges.right
      ? "linear-gradient(to right, transparent 0, black 16px, black calc(100% - 16px), transparent 100%)"
      : edges.right
        ? "linear-gradient(to right, black calc(100% - 24px), transparent 100%)"
        : edges.left
          ? "linear-gradient(to right, transparent 0, black 24px)"
          : undefined;

  return (
    <div className={cn("-mx-4 md:mx-0", className)}>
      <nav
        ref={scrollerRef}
        aria-label={ariaLabel}
        style={{ maskImage, WebkitMaskImage: maskImage }}
        className="no-scrollbar flex items-center gap-1 overflow-x-auto whitespace-nowrap px-4 py-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:px-0"
      >
        {items.map((item) => {
          const active = item.key === activeKey;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors duration-150 ease-out md:h-8",
                active
                  ? "bg-bg-muted text-text"
                  : "text-text-muted hover:bg-bg-subtle hover:text-text",
              )}
            >
              <span>{item.label}</span>
              {item.meta !== undefined ? (
                <span className="text-[11px] tabular-nums text-text-muted">{item.meta}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export default ScrollTabs;
