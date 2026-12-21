import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Section } from "@/components/lifeos/section";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { todayISO } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import { areas } from "@/server/db/schema";
import { getYearVision } from "@/server/services/goals";
import { plannerYear } from "@/components/planning/goal-periods";
import { VisionEditSheet } from "@/components/planning/vision-form";
import { AreaVisionList } from "@/components/planning/vision-area-list";

export const metadata: Metadata = { title: "Vision" };

export default async function VisionPage() {
  const db = await getDb();
  const year = plannerYear(todayISO());
  const [yearVision, areaRows] = await Promise.all([
    getYearVision(year),
    db.select().from(areas).orderBy(asc(areas.sortOrder), asc(areas.name)),
  ]);

  const areaStatements = Object.fromEntries(yearVision.byArea.entries());
  const visionAreas = areaRows.map((area) => ({
    id: area.id,
    name: area.name,
    color: area.color,
    icon: area.icon,
  }));
  const hasVision =
    yearVision.theme.trim().length > 0 ||
    yearVision.statement.trim().length > 0 ||
    [...yearVision.byArea.values()].some((value) => value.trim().length > 0);

  return (
    <Page width="reading">
      <PageHeader
        icon={Compass}
        title="Vision"
        description="The year in one line."
        actions={
          hasVision ? (
            <VisionEditSheet
              year={year}
              theme={yearVision.theme}
              statement={yearVision.statement}
              areas={visionAreas}
              areaStatements={areaStatements}
              hasVision
            />
          ) : null
        }
      />

      {hasVision ? (
        <div className="space-y-10 md:space-y-12">
          <div className="max-w-[760px]">
            {yearVision.theme ? (
              <p className="text-[20px] font-semibold leading-snug tracking-[-0.02em] text-text">
                {yearVision.theme}
              </p>
            ) : null}
            {yearVision.statement ? (
              <p className="mt-2 whitespace-pre-line text-[14px] leading-relaxed text-text-muted">
                {yearVision.statement}
              </p>
            ) : null}
          </div>

          <Section
            title="Area visions"
            description="What a good year looks like in each area of life."
          >
            {visionAreas.length === 0 ? (
              <EmptyState title="No areas yet. Add areas in Settings to write a vision for each one." />
            ) : (
              <AreaVisionList
                year={year}
                areas={visionAreas.map((area) => ({
                  ...area,
                  statement: areaStatements[area.id]?.trim() ?? "",
                }))}
              />
            )}
          </Section>
        </div>
      ) : (
        <EmptyState
          icon={Compass}
          title={`Nothing set for ${year} yet.`}
          action={
            <VisionEditSheet
              year={year}
              theme={yearVision.theme}
              statement={yearVision.statement}
              areas={visionAreas}
              areaStatements={areaStatements}
              hasVision={false}
            />
          }
        />
      )}
    </Page>
  );
}
