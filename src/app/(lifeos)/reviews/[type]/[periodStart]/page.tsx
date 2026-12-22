import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, NotebookPen } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { Button } from "@/components/ui/button";
import { addDays, addMonths, formatDate, formatInTimeZone, isValidISODate } from "@/lib/dates";
import { formatPercent } from "@/lib/format";
import {
  REVIEW_TEMPLATES,
  getReview,
  getReviewStats,
  isReviewType,
  reviewLabel,
  reviewPeriod,
  type ReviewType,
} from "@/server/services/reviews";
import { DeleteReviewButton, ReviewForm } from "@/components/planning/review-form";

type ReviewPageParams = { type: string; periodStart: string };

const UNIT_LABELS: Record<ReviewType, string> = {
  week: "week",
  month: "month",
  quarter: "quarter",
  year: "year",
};

function shiftPeriodStart(type: ReviewType, periodStart: string, direction: 1 | -1): string {
  if (type === "week") return reviewPeriod(type, addDays(periodStart, direction * 7)).start;
  if (type === "month") return reviewPeriod(type, addMonths(periodStart, direction)).start;
  if (type === "quarter") return reviewPeriod(type, addMonths(periodStart, direction * 3)).start;
  return reviewPeriod(type, addMonths(periodStart, direction * 12)).start;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<ReviewPageParams>;
}): Promise<Metadata> {
  const { type, periodStart } = await params;
  if (!isReviewType(type) || !isValidISODate(periodStart)) return { title: "Review" };
  const period = reviewPeriod(type, periodStart);
  return { title: `${REVIEW_TEMPLATES[type].label} · ${reviewLabel(type, period)}` };
}

export default async function ReviewDetailPage({
  params,
}: {
  params: Promise<ReviewPageParams>;
}) {
  const { type: rawType, periodStart: rawStart } = await params;
  if (!isReviewType(rawType) || !isValidISODate(rawStart)) notFound();

  const type = rawType;
  const period = reviewPeriod(type, rawStart);
  if (period.start !== rawStart) {
    redirect(`/reviews/${type}/${period.start}`);
  }

  const [review, stats] = await Promise.all([
    getReview(type, period.start),
    getReviewStats(period),
  ]);

  const template = REVIEW_TEMPLATES[type];
  const periodTitle = reviewLabel(type, period);
  const prevHref = `/reviews/${type}/${shiftPeriodStart(type, period.start, -1)}`;
  const nextHref = `/reviews/${type}/${shiftPeriodStart(type, period.start, 1)}`;
  const unit = UNIT_LABELS[type];
  const signedDelta = `${stats.goalsProgressDelta > 0 ? "+" : ""}${stats.goalsProgressDelta} pts`;
  const hasStats =
    stats.tasksDone > 0 ||
    stats.tasksCreated > 0 ||
    stats.goalsAvgProgress > 0 ||
    stats.goalsCompleted > 0 ||
    stats.wins > 0 ||
    stats.xpEarned > 0 ||
    (stats.screenTime?.daysLogged ?? 0) > 0;

  return (
    <Page width="reading">
      <PageHeader
        icon={NotebookPen}
        title={template.label}
        description={`${periodTitle} · Look back, plan forward.`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/reviews">All reviews</Link>
          </Button>
        }
      />

      <div className="mb-8 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Link
            href={prevHref}
            className="inline-flex h-11 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text lg:h-8"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Previous {unit}
          </Link>
          <Link
            href={nextHref}
            className="inline-flex h-11 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text lg:h-8"
          >
            Next {unit}
            <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
        <span className="text-[12px] tabular-nums text-text-muted">
          {formatDate(period.start)} – {formatDate(period.end)}
        </span>
      </div>

      <Section
        title="Auto-filled stats"
        description="The numbers for this period."
      >
        {hasStats ? (
          <div className="space-y-4">
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile
                label="Tasks completed"
                value={stats.tasksDone}
                hint={`${stats.tasksCreated} task${stats.tasksCreated === 1 ? "" : "s"} created in period`}
              />
              <StatTile
                label="Goals progress"
                value={formatPercent(stats.goalsAvgProgress)}
                delta={stats.goalsProgressDelta !== 0 ? `${signedDelta} vs start` : undefined}
                deltaTone={
                  stats.goalsProgressDelta > 0
                    ? "positive"
                    : stats.goalsProgressDelta < 0
                      ? "negative"
                      : "muted"
                }
                hint={
                  stats.goalsTracked === 0
                    ? "No goals in this period"
                    : `${stats.goalsCompleted} of ${stats.goalsTracked} goal${
                        stats.goalsTracked === 1 ? "" : "s"
                      } completed`
                }
              />
              <StatTile
                label="Wins logged"
                value={stats.wins}
                hint="Recorded in the daily pages"
              />
              <StatTile
                label="XP earned"
                value={stats.xpEarned.toLocaleString("en-IN")}
                hint="Across all modules"
              />
            </div>
            {stats.screenTime ? (
              <p className="text-[13px] leading-relaxed text-text-muted">
                Screen time:{" "}
                {stats.screenTime.daysLogged > 0
                  ? `${stats.screenTime.daysWithinLimit} of ${stats.screenTime.daysLogged} logged ${
                      stats.screenTime.daysLogged === 1 ? "day" : "days"
                    } stayed within every limit.`
                  : "No screen time logged in this period."}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-[13px] leading-relaxed text-text-muted">
            No activity logged in this period yet. The numbers will appear as you complete tasks,
            log wins and move goals forward.
          </p>
        )}
      </Section>

      <Section
        title="Reflection"
        description="Write what mattered. Save anytime."
      >
        <ReviewForm
          key={`${type}-${period.start}`}
          type={type}
          periodStart={period.start}
          prompts={template.prompts}
          defaultAnswers={review?.answers ?? {}}
        />
      </Section>

      {review ? (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
          <p className="text-[12px] tabular-nums text-text-muted">
            Last saved {formatDate(formatInTimeZone(review.updatedAt))}
          </p>
          <DeleteReviewButton id={review.id} redirectTo="/reviews" />
        </div>
      ) : null}
    </Page>
  );
}
