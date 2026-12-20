import * as React from "react";
import { cn } from "@/lib/utils";

type Tone = "cyan" | "gold" | "danger" | "quiet";

const TONE_CLASS: Record<Tone, string> = {
  cyan: "",
  gold: "hp-panel-gold",
  danger: "hp-panel-danger",
  quiet: "hp-panel-quiet",
};

const TONE_COLOR: Record<Tone, string> = {
  cyan: "#3FA9FF",
  gold: "#F5C451",
  danger: "#FF4D5E",
  quiet: "#3FA9FF",
};

export function SystemPanel({
  eyebrow,
  title,
  tone = "cyan",
  pulse = false,
  className,
  headerRight,
  children,
  ...props
}: React.ComponentProps<"section"> & {
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  tone?: Tone;
  pulse?: boolean;
  headerRight?: React.ReactNode;
}) {
  return (
    <section
      {...props}
      className={cn(
        "hp-panel relative",
        TONE_CLASS[tone],
        pulse && tone === "danger" && "hp-pulse",
        className,
      )}
      style={{ ["--hp-accent" as string]: TONE_COLOR[tone] }}
    >
      {eyebrow || title || headerRight ? (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            {eyebrow ? (
              <p
                className="hunter-mono text-[10.5px] uppercase tracking-[0.16em]"
                style={{ color: tone === "gold" ? "#F5C451" : tone === "danger" ? "#FF8A95" : "#5CB8FF" }}
              >
                {eyebrow}
              </p>
            ) : null}
            {title ? (
              <h2 className="hunter-display mt-1 text-[19px] leading-tight font-bold text-[#DCEBFF] md:text-[21px]">
                {title}
              </h2>
            ) : null}
          </div>
          {headerRight ? <div className="shrink-0">{headerRight}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}
