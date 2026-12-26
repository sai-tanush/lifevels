"use client";

import dynamic from "next/dynamic";

const LevelStair = dynamic(() => import("@/components/marketing/level-stair").then((mod) => mod.LevelStair), {
  ssr: false,
  loading: () => <div aria-hidden="true" className="h-full w-full" />,
});

export function LevelStairFigure() {
  return (
    <div className="mx-auto flex h-[320px] w-full max-w-[400px] items-center justify-center">
      <LevelStair />
    </div>
  );
}
