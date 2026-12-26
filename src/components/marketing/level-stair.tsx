"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  OPEN_APP_CLIMB_COMPLETE,
  OPEN_APP_CLIMB_END,
  OPEN_APP_CLIMB_START,
} from "@/components/marketing/open-app-cta";

type FigureHandle = {
  set(value: number): void;
  setRank?(rank: number): void;
  destroy(): void;
};

type HairlineFigure = {
  name: string;
  means: string;
  range: [number, number, number];
  mount(
    context: {
      stage: HTMLElement;
      svg: SVGElement;
      read: { textContent: string | null };
    },
    value: number,
  ): FigureHandle;
};

type HairlineKernel = {
  inject(root: Document): void;
  mk(tag: string, attrs?: Record<string, string>, parent?: Element): SVGElement;
};

declare global {
  interface Window {
    HL?: HairlineKernel;
    hairline?: (figure: HairlineFigure) => void;
  }
}

let kernelPromise: Promise<void> | null = null;

function appendScript(src: string, type?: "module"): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    if (type) script.type = type;
    script.addEventListener("load", () => {
      script.remove();
      resolve();
    });
    script.addEventListener("error", () => {
      script.remove();
      reject(new Error(`Failed to load ${src}`));
    });
    document.head.appendChild(script);
  });
}

function loadKernel(): Promise<void> {
  if (window.HL) return Promise.resolve();
  if (!kernelPromise) {
    kernelPromise = appendScript("/hairline/kernel.js").catch((error: unknown) => {
      kernelPromise = null;
      throw error;
    });
  }
  return kernelPromise;
}

const STAGE_VARS = {
  "--hairline-plate": "var(--bg)",
  "--hairline-hi": "var(--accent)",
  "--hairline-edge": "var(--text)",
  "--hairline-mid": "var(--text-muted)",
  "--hairline-lo": "var(--border)",
} as React.CSSProperties;

export function LevelStair({ className }: { className?: string }) {
  const stageRef = React.useRef<HTMLDivElement>(null);
  const readRef = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let disposed = false;
    let handle: FigureHandle | null = null;
    let text = "Rank E";
    let formRank = -1;

    const read = {
      get textContent() {
        return text;
      },
      set textContent(value: string | null) {
        if (value == null) {
          text = "";
        } else {
          const trimmed = value.trim();
          const rank = /^rank\s+([A-Za-z])$/i.exec(trimmed);
          if (trimmed === "" || trimmed.toLowerCase() === "rest") text = "Rank E";
          else if (rank) text = `Rank ${rank[1].toUpperCase()}`;
          else text = trimmed;
        }
        if (readRef.current) readRef.current.textContent = text;
      },
    };

    const rankFromNumber = (value: number): number =>
      Math.max(0, Math.min(5, Math.round(Number.isFinite(value) ? value : 0)));

    let inputRank = 0;
    let restRank = 0;
    let climbRank = -1;
    let climbing = false;
    let climbTimer: number | null = null;

    const applyRank = (rank: number) => {
      formRank = rank;
      stage.dataset.rank = String(rank);
      if (handle?.setRank) {
        handle.setRank(rank);
      } else {
        read.textContent = `Rank ${"EDCBAS"[rank]}`;
      }
    };

    const stopClimbTimer = () => {
      if (climbTimer !== null) {
        window.clearInterval(climbTimer);
        climbTimer = null;
      }
    };

    const completeClimb = () => {
      stopClimbTimer();
      climbing = true;
      climbRank = 5;
      applyRank(5);
    };

    const startClimb = () => {
      if (climbing) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        completeClimb();
        return;
      }
      climbing = true;
      climbRank = 0;
      applyRank(0);
      climbTimer = window.setInterval(() => {
        climbRank = Math.min(5, climbRank + 1);
        applyRank(climbRank);
        if (climbRank >= 5) stopClimbTimer();
      }, 150);
    };

    const endClimb = () => {
      if (!climbing) return;
      stopClimbTimer();
      climbing = false;
      climbRank = -1;
      applyRank(restRank);
    };

    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<{ rank?: number }>).detail;
      const rank = rankFromNumber(typeof detail?.rank === "number" ? detail.rank : 0);
      inputRank = rank;
      restRank = rank;
      if (!climbing) applyRank(inputRank);
    };
    const onSuccess = () => {
      inputRank = 5;
      restRank = 5;
      if (!climbing) applyRank(5);
    };

    window.addEventListener("waitlist:progress", onProgress);
    window.addEventListener("waitlist:success", onSuccess);
    window.addEventListener(OPEN_APP_CLIMB_START, startClimb);
    window.addEventListener(OPEN_APP_CLIMB_COMPLETE, completeClimb);
    window.addEventListener(OPEN_APP_CLIMB_END, endClimb);

    const host = (figure: HairlineFigure) => {
      const HL = window.HL;
      if (disposed || !HL) return;
      try {
        HL.inject(document);
        stage.setAttribute("data-hairline", figure.name);
        const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, stage);
        handle = figure.mount({ stage, svg, read }, figure.range[1]);
        if (formRank >= 0) handle.setRank?.(formRank);
      } catch {
        stage.replaceChildren();
      }
    };

    void (async () => {
      try {
        await loadKernel();
        if (disposed) return;
        window.hairline = host;
        await appendScript("/hairline/level-stair.js", "module");
      } catch {
        // The text fallback in the caption stays in place if the drawing cannot load.
      }
    })();

    return () => {
      disposed = true;
      stopClimbTimer();
      window.removeEventListener("waitlist:progress", onProgress);
      window.removeEventListener("waitlist:success", onSuccess);
      window.removeEventListener(OPEN_APP_CLIMB_START, startClimb);
      window.removeEventListener(OPEN_APP_CLIMB_COMPLETE, completeClimb);
      window.removeEventListener(OPEN_APP_CLIMB_END, endClimb);
      handle?.destroy();
      handle = null;
      if (window.hairline === host) delete window.hairline;
      stage.removeAttribute("data-hairline");
      delete stage.dataset.rank;
      stage.replaceChildren();
    };
  }, []);

  return (
    <figure
      className={cn("relative m-0 flex aspect-[5/4] h-full w-full flex-col text-text", className)}
      data-level-stair
    >
      <div
        ref={stageRef}
        aria-hidden="true"
        className="relative aspect-auto min-h-0 w-full flex-1"
        style={STAGE_VARS}
      />
      <figcaption className="mt-2 flex shrink-0 justify-center text-center text-[12px] tabular-nums leading-none text-text-muted">
        <span className="sr-only">
          A level stair of six blocks climbs from rank E to rank S, with one to six pips on each
          step. Move the pointer across it or type your email below to send the climber to that
          rank.
        </span>
        <span
          ref={readRef}
          data-testid="level-stair-read"
          data-level-stair-read
          aria-hidden="true"
          className="select-none"
        >
          Rank E
        </span>
      </figcaption>
    </figure>
  );
}
