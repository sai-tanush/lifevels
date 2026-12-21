import * as React from "react";
import { cn } from "@/lib/utils";

export type SystemPanelTone = "default" | "gold" | "danger";

const TONE_CLASS: Record<SystemPanelTone, string> = {
  default: "",
  gold: "hp-panel-gold",
  danger: "hp-panel-danger",
};

const TONE_COLOR: Record<SystemPanelTone, string> = {
  default: "#3FA9FF",
  gold: "#F5C451",
  danger: "#FF4D5E",
};

export function SystemPanel({
  eyebrow,
  title,
  tone = "default",
  pulse = false,
  shimmer = false,
  className,
  headerRight,
  children,
  ...props
}: React.ComponentProps<"section"> & {
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  tone?: SystemPanelTone;
  pulse?: boolean;
  shimmer?: boolean;
  headerRight?: React.ReactNode;
}) {
  const hasHeader = Boolean(eyebrow || title || headerRight);
  const glyph = tone === "danger" ? "[!]" : "◆";

  return (
    <section
      {...props}
      data-tone={tone}
      className={cn(
        "hp-panel sys-window relative",
        TONE_CLASS[tone],
        pulse && tone === "danger" && "hp-pulse",
        className,
      )}
      style={{ ["--hp-accent" as string]: TONE_COLOR[tone] }}
    >
      {shimmer ? <span className="hp-shimmer" aria-hidden="true" /> : null}
      {hasHeader ? (
        <header className="sys-window-head">
          <div className="sys-head-row">
            <div className="sys-head-left">
              {eyebrow ? <span className="sys-head-eyebrow">{eyebrow}</span> : null}
            </div>
            {title ? (
              <h2 className="sys-head-title">
                <span className="sys-head-glyph" aria-hidden="true">
                  {glyph}
                </span>
                <span className="min-w-0">{title}</span>
              </h2>
            ) : null}
            <div className="sys-head-right">
              {headerRight ? <div className="shrink-0">{headerRight}</div> : null}
            </div>
          </div>
        </header>
      ) : null}
      {children}
    </section>
  );
}
