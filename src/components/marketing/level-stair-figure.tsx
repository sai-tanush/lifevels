"use client";

import dynamic from "next/dynamic";

const LevelStair = dynamic(() => import("@/components/marketing/level-stair").then((mod) => mod.LevelStair), {
  ssr: false,
  loading: () => <div aria-hidden="true" className="h-full w-full" />,
});

export function LevelStairFigure() {
  return (
    <div className="h-[240px] w-full sm:h-[280px]">
      <LevelStair />
    </div>
  );
}
