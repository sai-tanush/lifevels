"use client";

import * as React from "react";
import { LevelUpOverlay } from "./level-up-overlay";
import { RankUpOverlay } from "./rank-up-overlay";
import { QuestClearOverlay } from "./quest-board";

export type DevPreviewKind = "levelup" | "rankup" | "questclear" | "penalty";

const PREVIEW_KINDS: readonly string[] = ["levelup", "rankup", "questclear", "penalty"];
const DEV = process.env.NODE_ENV !== "production";

/** Dev-only `?preview=levelup|rankup|questclear|penalty` reader; disabled in production. */
export function useDevPreviewKind(): DevPreviewKind | null {
  const [kind, setKind] = React.useState<DevPreviewKind | null>(null);

  React.useEffect(() => {
    if (!DEV) return;
    const param = new URLSearchParams(window.location.search).get("preview");
    if (param && PREVIEW_KINDS.includes(param)) {
      setKind(param as DevPreviewKind);
    }
  }, []);

  return kind;
}

export function DevPreviewOverlays({
  kind,
  onClose,
}: {
  kind: DevPreviewKind | null;
  onClose?: () => void;
}) {
  const [open, setOpen] = React.useState(true);

  React.useEffect(() => {
    setOpen(true);
  }, [kind]);

  React.useEffect(() => {
    if (!DEV || kind !== "penalty") return;
    const root = document.querySelector(".hunter-root");
    root?.setAttribute("data-penalty", "true");
    return () => {
      root?.removeAttribute("data-penalty");
    };
  }, [kind]);

  if (!DEV || !kind) return null;
  const close = () => {
    setOpen(false);
    onClose?.();
  };

  if (kind === "levelup") {
    return (
      <LevelUpOverlay
        open={open}
        level={27}
        rank="C"
        statGains={{ STR: 2, END: 1, AGI: 1, VIT: 1 }}
        preview
        onClose={close}
      />
    );
  }
  if (kind === "rankup") {
    return (
      <RankUpOverlay open={open} rank="B" previousRank="C" level={35} preview onClose={close} />
    );
  }
  if (kind === "questclear") {
    return <QuestClearOverlay preview xp={150} title="Strength Training" onClose={close} />;
  }
  return null;
}
