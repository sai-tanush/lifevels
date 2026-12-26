"use client";

import dynamic from "next/dynamic";

const LevelStair = dynamic(() => import("@/components/marketing/level-stair").then((mod) => mod.LevelStair), {
  ssr: false,
  loading: () => <div aria-hidden="true" className="aspect-[5/4] w-full" />,
});

export function LevelStairFigure() {
  return (
    <div className="mx-auto w-full max-w-[400px]">
      <LevelStair />
    </div>
  );
}
