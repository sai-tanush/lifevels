import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { resolveIcon } from "@/lib/icons";
import { areaColorVar } from "@/lib/area-colors";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { todayISO } from "@/lib/dates";
import { db } from "@/server/db/client";
import { areas } from "@/server/db/schema";
import { getYearVision } from "@/server/services/goals";
import { plannerYear } from "@/components/planning/goal-periods";
import { VisionEditSheet } from "@/components/planning/vision-form";

export const metadata: Metadata = { title: "Vision" };

export default async function VisionPage() {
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

          <section>
            <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
              Area visions
            </h2>
            <p className="mt-0.5 text-[13px] text-text-muted">
              What a good year looks like in each area of life.
            </p>
            {visionAreas.length === 0 ? (
              <p className="mt-4 text-[13px] text-text-muted">
                No areas yet. Add areas in Settings to write a vision for each one.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-border/70">
                {visionAreas.map((area) => {
                  const Icon = resolveIcon(area.icon);
                  const statement = areaStatements[area.id]?.trim() ?? "";
                  return (
                    <div
                      key={area.id}
                      className="grid gap-1.5 py-4 md:grid-cols-[180px_minmax(0,1fr)] md:gap-6"
                    >
                      <div className="flex items-center gap-2">
                        <Icon
                          className="h-4 w-4 shrink-0 text-text-muted"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="flex items-center gap-2 text-[13px] font-medium text-text">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: areaColorVar(area.color) }}
                            aria-hidden="true"
                          />
                          {area.name}
                        </span>
                      </div>
                      {statement ? (
                        <p className="whitespace-pre-line text-[14px] leading-relaxed text-text">
                          {statement}
                        </p>
                      ) : (
                        <p className="text-[13px] text-text-muted">
                          No vision for this area yet.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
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
