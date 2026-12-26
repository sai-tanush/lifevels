"use client";

import * as React from "react";
import Lenis from "lenis";
import {
  motion,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import { cn } from "@/lib/utils";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const FINE_POINTER_QUERY = "(hover: hover) and (pointer: fine)";
const LAUNCH_DATE = new Date(2027, 0, 1, 0, 0, 0, 0);
const RANK_LABELS = ["E", "D", "C", "B", "A", "S"] as const;

export type FaqItem = { question: string; answer: string };

export function emailRank(raw: string): number {
  const value = raw.trim();
  if (!value || /\s/.test(value)) return 0;
  if (!/^[A-Za-z0-9._%+-]*@?[A-Za-z0-9.-]*$/.test(value)) return 0;
  const parts = value.split("@");
  if (parts.length > 2) return 0;
  const [local, domain] = parts;
  if (!local) return 0;
  if (parts.length === 1) return 1;
  if (!domain) return 1;
  if (domain.startsWith(".") || domain.includes("..")) return 0;
  const dot = domain.indexOf(".");
  if (dot === -1) return 2;
  const tld = domain.slice(dot + 1);
  if (!/^[A-Za-z]*$/.test(tld)) return 0;
  if (tld.length < 2) return 3;
  return 4;
}

export function rankLabel(rank: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(rank)));
  return `Rank ${RANK_LABELS[clamped]}`;
}

function inViewport(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.top < window.innerHeight && rect.bottom > 0;
}

export function ChromeMotion() {
  React.useLayoutEffect(() => {
    const media = window.matchMedia(REDUCED_MOTION_QUERY);
    let headObserver: IntersectionObserver | null = null;
    let rowObserver: IntersectionObserver | null = null;
    let footerObserver: IntersectionObserver | null = null;
    const heads = Array.from(document.querySelectorAll<HTMLElement>("main section h2"));
    const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-trust-row]"));
    const hairlines = Array.from(
      document.querySelectorAll<HTMLElement>("[data-trust-hairline]"),
    );
    const footerWord = document.querySelector<HTMLElement>("[data-footer-word]");
    const footerLetters = footerWord
      ? Array.from(footerWord.querySelectorAll<HTMLElement>("[data-footer-letter]"))
      : [];
    const footerMark = footerWord?.querySelector<HTMLElement>("[data-footer-mark]") ?? null;

    const clear = () => {
      headObserver?.disconnect();
      rowObserver?.disconnect();
      footerObserver?.disconnect();
      headObserver = null;
      rowObserver = null;
      footerObserver = null;
      for (const el of heads) el.removeAttribute("data-reveal-head");
      for (const el of hairlines) el.removeAttribute("data-trust-state");
      for (const el of footerLetters) el.removeAttribute("data-footer-letter-state");
      footerMark?.removeAttribute("data-footer-mark-state");
    };

    const setup = () => {
      clear();
      if (media.matches) return;

      headObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            el.setAttribute("data-reveal-head", "seen");
            headObserver?.unobserve(el);
          }
        },
        { threshold: 0.2, rootMargin: "0px 0px -8% 0px" },
      );

      for (const el of heads) {
        if (inViewport(el)) {
          el.setAttribute("data-reveal-head", "seen");
        } else {
          headObserver.observe(el);
        }
      }

      rowObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const row = entry.target as HTMLElement;
            for (const line of row.querySelectorAll<HTMLElement>("[data-trust-hairline]")) {
              line.setAttribute("data-trust-state", "seen");
            }
            rowObserver?.unobserve(row);
          }
        },
        { threshold: 0.15, rootMargin: "0px 0px -8% 0px" },
      );

      for (const row of rows) {
        const lines = Array.from(row.querySelectorAll<HTMLElement>("[data-trust-hairline]"));
        if (inViewport(row)) {
          for (const line of lines) line.setAttribute("data-trust-state", "seen");
        } else {
          for (const line of lines) line.setAttribute("data-trust-state", "pending");
          rowObserver.observe(row);
        }
      }

      if (footerWord) {
        const revealFooter = () => {
          for (const letter of footerLetters) {
            letter.setAttribute("data-footer-letter-state", "seen");
          }
          footerMark?.setAttribute("data-footer-mark-state", "seen");
        };
        if (inViewport(footerWord)) {
          revealFooter();
        } else {
          for (const letter of footerLetters) {
            letter.setAttribute("data-footer-letter-state", "pending");
          }
          footerMark?.setAttribute("data-footer-mark-state", "pending");
          footerObserver = new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                revealFooter();
                footerObserver?.disconnect();
                footerObserver = null;
              }
            },
            { threshold: 0.2 },
          );
          footerObserver.observe(footerWord);
        }
      }
    };

    setup();
    media.addEventListener("change", setup);

    return () => {
      media.removeEventListener("change", setup);
      clear();
    };
  }, []);

  return null;
}

export function ChapterSection({
  chapter,
  children,
}: {
  chapter: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], [34, -34]);
  const fill = useTransform(scrollYProgress, [0.36, 0.58], [0, 1]);
  const clipPath = useTransform(fill, (value) => `inset(${Math.round((1 - value) * 100)}% 0% 0% 0%)`);

  return (
    <div ref={ref} className="relative" data-chapter-section={chapter}>
      {children}
      <motion.div
        aria-hidden="true"
        className="chapter-numeral pointer-events-none absolute top-2 z-10 hidden select-none font-marketing text-[clamp(3.25rem,6vw,5.5rem)] font-extrabold leading-none tracking-[-0.04em] md:block"
        style={{ y }}
      >
        <span className="chapter-numeral-outline">{chapter}</span>
        <motion.span
          className="chapter-numeral-fill absolute inset-0"
          style={{ clipPath }}
        >
          {chapter}
        </motion.span>
      </motion.div>
    </div>
  );
}

export function FaqList({ items }: { items: readonly FaqItem[] }) {
  const [openIndex, setOpenIndex] = React.useState<number | null>(null);
  const [expandedIndex, setExpandedIndex] = React.useState<number | null>(null);
  const [openAttrs, setOpenAttrs] = React.useState<ReadonlySet<number>>(() => new Set());
  const frameRef = React.useRef<number | null>(null);
  const timerRef = React.useRef<number | null>(null);

  React.useEffect(
    () => () => {
      if (frameRef.current != null) window.cancelAnimationFrame(frameRef.current);
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const cancelPending = () => {
    if (frameRef.current != null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const toggle = (index: number) => {
    cancelPending();
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;

    if (openIndex === index) {
      setOpenIndex(null);
      setExpandedIndex(null);
      if (reduced) {
        setOpenAttrs(new Set());
      } else {
        timerRef.current = window.setTimeout(() => {
          setOpenAttrs(new Set());
          timerRef.current = null;
        }, 170);
      }
      return;
    }

    setOpenIndex(index);
    setOpenAttrs((prev) => new Set(prev).add(index));
    if (reduced) {
      setExpandedIndex(index);
      return;
    }
    setExpandedIndex(null);
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      setExpandedIndex(index);
    });
    timerRef.current = window.setTimeout(() => {
      setOpenAttrs(new Set([index]));
      timerRef.current = null;
    }, 260);
  };

  return (
    <div className="mt-12 max-w-[800px] border-t border-border" data-testid="faq-list">
      {items.map((faq, index) => {
        const isOpen = openIndex === index;
        const isExpanded = expandedIndex === index;
        const panelId = `faq-panel-${index}`;
        return (
          <details
            key={faq.question}
            className="group border-b border-border"
            open={openAttrs.has(index)}
            data-faq-item
            data-open={isOpen ? "true" : "false"}
          >
            <summary
              onClick={(event) => {
                event.preventDefault();
                toggle(index);
              }}
              aria-controls={panelId}
              className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-5 text-[16px] font-medium text-text transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden"
            >
              <span>{faq.question}</span>
              <svg
                viewBox="0 0 16 16"
                className={cn(
                  "h-4 w-4 shrink-0 text-text-muted transition-transform duration-150 ease-out motion-reduce:transition-none",
                )}
                style={{ transform: isOpen ? "rotate(45deg)" : "none" }}
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
              >
                <path d="M8 3.25v9.5M3.25 8h9.5" />
              </svg>
            </summary>
            <div
              id={panelId}
              className={cn(
                "grid transition-[grid-template-rows,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                isOpen ? "duration-[240ms]" : "duration-[150ms]",
              )}
              style={{ gridTemplateRows: isExpanded ? "1fr" : "0fr", opacity: isExpanded ? 1 : 0 }}
            >
              <div className="min-h-0 overflow-hidden">
                <p className="max-w-[62ch] pb-5 pr-8 text-pretty text-[16px] leading-relaxed text-text-muted">
                  {faq.answer}
                </p>
              </div>
            </div>
          </details>
        );
      })}
    </div>
  );
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => {
    finished: Promise<void>;
    ready: Promise<void>;
  };
};

export function ThemeViewTransition({ children }: { children: React.ReactNode }) {
  const hostRef = React.useRef<HTMLSpanElement>(null);
  const bypassRef = React.useRef(false);

  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const doc = document as ViewTransitionDocument;

    const onClick = (event: MouseEvent) => {
      if (bypassRef.current) return;
      if (typeof doc.startViewTransition !== "function") return;
      if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return;
      const target = event.target instanceof Element ? event.target.closest("button") : null;
      if (!(target instanceof HTMLButtonElement) || !host.contains(target)) return;

      event.preventDefault();
      event.stopPropagation();

      const rect = target.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );
      const root = document.documentElement;
      root.style.setProperty("--vt-x", `${Math.round(x)}px`);
      root.style.setProperty("--vt-y", `${Math.round(y)}px`);
      root.style.setProperty("--vt-r", `${Math.ceil(radius)}px`);
      root.classList.add("theme-vt");

      const transition = doc.startViewTransition!(
        () =>
          new Promise<void>((resolve) => {
            let settled = false;
            let timer = 0;
            const observer = new MutationObserver(settle);
            function settle() {
              if (settled) return;
              settled = true;
              observer.disconnect();
              window.clearTimeout(timer);
              resolve();
            }
            observer.observe(root, {
              attributes: true,
              attributeFilter: ["class", "style", "data-theme"],
            });
            timer = window.setTimeout(settle, 140);
            bypassRef.current = true;
            try {
              target.click();
            } finally {
              bypassRef.current = false;
            }
          }),
      );
      const cleanup = () => root.classList.remove("theme-vt");
      transition?.finished?.then(cleanup, cleanup);
    };

    host.addEventListener("click", onClick, true);
    return () => host.removeEventListener("click", onClick, true);
  }, []);

  return (
    <span ref={hostRef} className="contents">
      {children}
    </span>
  );
}

export function Magnetic({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 170, damping: 26, mass: 0.8 });
  const sy = useSpring(y, { stiffness: 170, damping: 26, mass: 0.8 });
  const [enabled, setEnabled] = React.useState(false);

  React.useEffect(() => {
    const fine = window.matchMedia(FINE_POINTER_QUERY);
    const reduce = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setEnabled(fine.matches && !reduce.matches);
    update();
    fine.addEventListener("change", update);
    reduce.addEventListener("change", update);
    return () => {
      fine.removeEventListener("change", update);
      reduce.removeEventListener("change", update);
    };
  }, []);

  return (
    <motion.span
      ref={ref}
      data-magnetic
      className={cn("inline-flex", className)}
      style={{ x: sx, y: sy }}
      onPointerMove={(event) => {
        if (!enabled || !ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        const dx = (event.clientX - (rect.left + rect.width / 2)) / Math.max(rect.width / 2, 1);
        const dy = (event.clientY - (rect.top + rect.height / 2)) / Math.max(rect.height / 2, 1);
        x.set(Math.max(-1, Math.min(1, dx)) * 6);
        y.set(Math.max(-1, Math.min(1, dy)) * 6);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.span>
  );
}

export function SmoothScroll() {
  React.useEffect(() => {
    const reduce = window.matchMedia(REDUCED_MOTION_QUERY);
    const fine = window.matchMedia(FINE_POINTER_QUERY);
    let lenis: Lenis | null = null;
    let onClick: ((event: MouseEvent) => void) | null = null;

    const teardown = () => {
      if (onClick) {
        document.removeEventListener("click", onClick, true);
        onClick = null;
      }
      lenis?.destroy();
      lenis = null;
    };

    const setup = () => {
      teardown();
      if (reduce.matches || !fine.matches) return;
      const instance = new Lenis({
        autoRaf: true,
        duration: 0.9,
        smoothWheel: true,
        syncTouch: false,
        anchors: false,
      });
      lenis = instance;
      onClick = (event: MouseEvent) => {
        if (event.defaultPrevented || event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const anchor =
          event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
        if (!anchor) return;
        const url = new URL(anchor.href, window.location.href);
        if (
          url.origin !== window.location.origin ||
          url.pathname !== window.location.pathname ||
          !url.hash
        ) {
          return;
        }
        const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
        if (!target) return;
        event.preventDefault();
        event.stopPropagation();
        instance.scrollTo(target, { duration: 0.9 });
        window.history?.replaceState?.(null, "", url.hash);
      };
      document.addEventListener("click", onClick, true);
      if (window.location.hash) {
        const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
        if (target) {
          window.requestAnimationFrame(() => {
            instance.scrollTo(target, { immediate: true });
          });
        }
      }
    };

    setup();
    reduce.addEventListener("change", setup);
    fine.addEventListener("change", setup);
    return () => {
      reduce.removeEventListener("change", setup);
      fine.removeEventListener("change", setup);
      teardown();
    };
  }, []);

  return null;
}

function RollingDigits({ value, length }: { value: number; length: number }) {
  const digits = String(value).padStart(length, "0").split("");
  return (
    <span className="inline-flex items-baseline tabular-nums">
      {digits.map((digit, index) => (
        <span
          key={index}
          className="inline-flex h-[1.4em] w-[1ch] items-center justify-center overflow-hidden align-baseline tabular-nums"
        >
          <span
            key={digit}
            className="landing-digit-roll inline-block leading-[1.4em]"
            data-rolling-digit
          >
            {digit}
          </span>
        </span>
      ))}
    </span>
  );
}

export function HeroCountdown() {
  const ref = React.useRef<HTMLParagraphElement>(null);
  const [now, setNow] = React.useState<Date | null>(null);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let timer: number | null = null;
    let visible = false;
    const tick = () => setNow(new Date());
    const start = () => {
      if (timer != null) return;
      tick();
      timer = window.setInterval(tick, 1000);
    };
    const stop = () => {
      if (timer == null) return;
      window.clearInterval(timer);
      timer = null;
    };
    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
        if (visible) start();
        else stop();
      },
      { threshold: 0 },
    );
    observer.observe(node);
    tick();
    return () => {
      observer.disconnect();
      stop();
    };
  }, []);

  if (!now) {
    return (
      <p
        ref={ref}
        data-testid="hero-countdown"
        className="mt-5 flex h-5 items-center text-[12px] leading-none text-text-muted"
      >
        Starts 1 Jan 2027
      </p>
    );
  }

  if (now.getTime() >= LAUNCH_DATE.getTime()) {
    const day = Math.max(
      1,
      Math.min(365, Math.floor((now.getTime() - LAUNCH_DATE.getTime()) / 86_400_000) + 1),
    );
    return (
      <p
        ref={ref}
        data-testid="hero-countdown"
        className="mt-5 flex h-5 items-center gap-1 text-[12px] leading-none text-text-muted tabular-nums"
      >
        <span>
          Day <RollingDigits value={day} length={day >= 100 ? 3 : 2} />
        </span>{" "}
        <span>of 365</span>
      </p>
    );
  }

  const remaining = LAUNCH_DATE.getTime() - now.getTime();
  const totalMinutes = Math.max(0, Math.floor(remaining / 60_000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  return (
    <p
      ref={ref}
      data-testid="hero-countdown"
      className="mt-5 flex h-5 items-center gap-1 text-[12px] leading-none text-text-muted tabular-nums"
    >
      <span>2027 begins in</span>{" "}
      <RollingDigits value={days} length={Math.max(2, String(days).length)} />{" "}
      <span>{days === 1 ? "day," : "days,"}</span>{" "}
      <RollingDigits value={hours} length={2} />{" "}
      <span>{hours === 1 ? "hour," : "hours,"}</span>{" "}
      <RollingDigits value={minutes} length={2} />{" "}
      <span>{minutes === 1 ? "minute" : "minutes"}</span>
    </p>
  );
}
