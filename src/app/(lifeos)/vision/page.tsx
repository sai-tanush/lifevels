import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { Compass } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { todayISO } from "@/lib/dates";
import { db } from "@/server/db/client";
import { areas } from "@/server/db/schema";
import { getYearVision } from "@/server/services/goals";
import { plannerYear } from "@/components/planning/goal-periods";
import { VisionForm } from "@/components/planning/vision-form";

export const metadata: Metadata = { title: "Vision" };

export default async function VisionPage() {
  const year = plannerYear(todayISO());
  const [yearVision, areaRows] = await Promise.all([
    getYearVision(year),
    db.select().from(areas).orderBy(asc(areas.sortOrder), asc(areas.name)),
  ]);

  const areaStatements = Object.fromEntries(yearVision.byArea.entries());
  const hasVision =
    yearVision.theme.trim().length > 0 || yearVision.statement.trim().length > 0;

  return (
    <Page>
      <PageHeader
        icon={Compass}
        title="Vision"
        description={`The ${year} theme and what each area of life is for. Shown on the dashboard so the year stays in view.`}
      />

      {hasVision ? (
        <div className="mb-10 max-w-[760px]">
          {yearVision.theme ? (
            <p className="text-[20px] font-semibold leading-snug tracking-[-0.02em] text-text md:text-[22px]">
              {yearVision.theme}
            </p>
          ) : null}
          {yearVision.statement ? (
            <p className="mt-2 whitespace-pre-line text-[14px] leading-relaxed text-text-muted">
              {yearVision.statement}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mb-10 text-[13px] text-text-muted">
          Nothing set for {year} yet. Start with one line below.
        </p>
      )}

      <VisionForm
        year={year}
        theme={yearVision.theme}
        statement={yearVision.statement}
        areas={areaRows.map((area) => ({
          id: area.id,
          name: area.name,
          color: area.color,
          icon: area.icon,
        }))}
        areaStatements={areaStatements}
      />
    </Page>
  );
}
