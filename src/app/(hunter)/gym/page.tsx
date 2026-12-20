import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = { title: "Gym" };

export default function GymPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[720px] flex-col justify-center px-4 py-12 md:px-8">
      <div className="border border-[#3FA9FF]/60 bg-[#0A1224]/85 p-6 shadow-[0_0_12px_rgba(63,169,255,0.25)] md:p-8">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#3FA9FF]">
          Hunter System
        </p>
        <h1 className="mt-2 font-display text-[30px] font-semibold uppercase leading-none tracking-[0.12em] text-[#DCEBFF]">
          Gym
        </h1>
        <p className="mt-4 font-mono text-[13px] leading-relaxed text-[#9FB6D4]">
          Status window, daily quests, workout log and records are not built yet.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex items-center gap-2 rounded-sm font-mono text-[12px] uppercase tracking-[0.08em] text-[#3FA9FF] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Back to Life OS
        </Link>
      </div>
    </main>
  );
}
