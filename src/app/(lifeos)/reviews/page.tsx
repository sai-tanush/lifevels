import type { Metadata } from "next";
import Link from "next/link";
import { NotebookPen } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { formatDate, formatInTimeZone, todayISO } from "@/lib/dates";
import {
  REVIEW_TEMPLATES,
  getReviewHistory,
  reviewLabel,
  reviewPeriod,
  type ReviewType,
} from "@/server/services/reviews";
import { DeleteReviewButton, ReviewPicker } from "@/components/planning/review-form";

export const metadata: Metadata = { title: "Reviews" };

const REVIEW_ORDER: ReviewType[] = ["week", "month", "quarter", "year"];
const TYPE_LABELS: Record<ReviewType, string> = {
  week: "Weekly",
  month: "Monthly",
  quarter: "Quarterly",
  year: "Yearly",
};

export default async function ReviewsPage() {
  const today = todayISO();
  const history = await getReviewHistory();

  const starters = REVIEW_ORDER.map((type) => {
    const period = reviewPeriod(type, today);
    const existing = history.find(
      (review) => review.type === type && review.periodStart === period.start,
    );
    return { type, period, existing };
  });

  const currentWeek = reviewPeriod("week", today);

  return (
    <Page>
      <PageHeader
        icon={NotebookPen}
        title="Reviews"
        description="Close the week, month, quarter or year. Each template pre-fills the period's stats so you can focus on the reflection."
      />

      <Section
        title="Start a review"
        description="Pick a template for the current period, or open any date from the picker below."
      >
        <ul>
          {starters.map(({ type, period, existing }) => (
            <li
              key={type}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 py-3 last:border-b-0"
            >
              <div className="min-w-0">
                <p className="text-[14px] font-medium leading-snug text-text">
                  {REVIEW_TEMPLATES[type].label}
                </p>
                <p className="mt-0.5 text-[12.5px] text-text-muted">
                  {REVIEW_TEMPLATES[type].description}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="text-[12px] tabular-nums text-text-muted">
                  {reviewLabel(type, period)}
                </span>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/reviews/${type}/${period.start}`}>
                    {existing ? "Open review" : "Start review"}
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-6 border-t border-border pt-5">
          <p className="mb-3 text-[12px] font-medium text-text-muted">Open another period</p>
          <ReviewPicker
            types={REVIEW_ORDER.map((type) => ({ value: type, label: TYPE_LABELS[type] }))}
            defaultAnchor={today}
          />
        </div>
      </Section>

      <Section
        title="History"
        description={
          history.length === 0
            ? "Saved reviews appear here, newest first."
            : `${history.length} saved review${history.length === 1 ? "" : "s"}, newest first.`
        }
      >
        {history.length === 0 ? (
          <EmptyState
            icon={NotebookPen}
            title="No reviews yet."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={`/reviews/week/${currentWeek.start}`}>Start weekly review</Link>
              </Button>
            }
          />
        ) : (
          <ul>
            {history.map((review) => {
              const firstAnswer = Object.values(review.answers).find(
                (answer) => answer.trim().length > 0,
              );
              const periodLabel = reviewLabel(review.type, {
                start: review.periodStart,
                end: review.periodEnd,
              });
              return (
                <li
                  key={review.id}
                  className="flex items-start justify-between gap-3 border-b border-border/70 py-3 last:border-b-0"
                >
                  <Link
                    href={`/reviews/${review.type}/${review.periodStart}`}
                    className="min-w-0 flex-1 group"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-[13.5px] font-medium text-text transition-colors duration-150 ease-out group-hover:text-accent">
                        {REVIEW_TEMPLATES[review.type].label}
                      </span>
                      <span className="text-[12px] tabular-nums text-text-muted">
                        {periodLabel}
                      </span>
                    </div>
                    {firstAnswer ? (
                      <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed text-text-muted">
                        {firstAnswer}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[11.5px] tabular-nums text-text-muted">
                      Updated {formatDate(formatInTimeZone(review.updatedAt))}
                    </p>
                  </Link>
                  <DeleteReviewButton id={review.id} />
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </Page>
  );
}
