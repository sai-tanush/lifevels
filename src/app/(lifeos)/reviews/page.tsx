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
import { DeleteReviewButton, ReviewStartSheet } from "@/components/planning/review-form";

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
    <Page width="reading">
      <PageHeader
        icon={NotebookPen}
        title="Reviews"
        description="Look back, then plan forward."
        actions={
          <ReviewStartSheet
            starts={starters.map(({ type, period, existing }) => ({
              type,
              label: REVIEW_TEMPLATES[type].label,
              description: REVIEW_TEMPLATES[type].description,
              href: `/reviews/${type}/${period.start}`,
              periodLabel: reviewLabel(type, period),
              existing: Boolean(existing),
            }))}
            types={REVIEW_ORDER.map((type) => ({ value: type, label: TYPE_LABELS[type] }))}
            defaultAnchor={today}
          />
        }
      />

      <Section
        title="History"
        description={
          history.length === 0
            ? "Saved reviews show up here."
            : `${history.length} saved review${history.length === 1 ? "" : "s"}.`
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
                  className="flex items-start justify-between gap-3 border-b border-border py-3 last:border-b-0"
                >
                  <Link
                    href={`/reviews/${review.type}/${review.periodStart}`}
                    className="min-w-0 flex-1 group"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-[14px] font-medium text-text transition-colors duration-150 ease-out group-hover:text-accent-text">
                        {REVIEW_TEMPLATES[review.type].label}
                      </span>
                      <span className="text-[12px] tabular-nums text-text-muted">
                        {periodLabel}
                      </span>
                    </div>
                    {firstAnswer ? (
                      <p className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-text-muted">
                        {firstAnswer}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[12px] tabular-nums text-text-muted">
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
