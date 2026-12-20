"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { saveReviewAction, deleteReviewAction } from "@/app/(lifeos)/reviews/actions";

export type ReviewPromptProp = { key: string; label: string; placeholder: string };

export function ReviewForm({
  type,
  periodStart,
  prompts,
  defaultAnswers,
}: {
  type: string;
  periodStart: string;
  prompts: ReviewPromptProp[];
  defaultAnswers: Record<string, string>;
}) {
  const [state, formAction, pending] = React.useActionState(saveReviewAction, undefined);

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="periodStart" value={periodStart} />

      {prompts.map((prompt) => (
        <div key={prompt.key} className="space-y-1.5">
          <Label htmlFor={`review-${prompt.key}`}>{prompt.label}</Label>
          <Textarea
            id={`review-${prompt.key}`}
            name={prompt.key}
            defaultValue={defaultAnswers[prompt.key] ?? ""}
            placeholder={prompt.placeholder}
            rows={4}
            maxLength={4000}
            disabled={pending}
            className="min-h-[104px] resize-y leading-relaxed"
          />
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save review"}
        </Button>
        {state?.error ? (
          <span role="alert" className="text-[12px] text-danger">
            {state.error}
          </span>
        ) : null}
        {state?.success ? (
          <span role="status" className="text-[12px] text-success">
            {state.success}
          </span>
        ) : null}
      </div>
    </form>
  );
}

export function ReviewPicker({
  types,
  defaultType = "week",
  defaultAnchor,
}: {
  types: Array<{ value: string; label: string }>;
  defaultType?: string;
  defaultAnchor: string;
}) {
  const router = useRouter();
  const [type, setType] = React.useState(defaultType);
  const [anchor, setAnchor] = React.useState(defaultAnchor);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!anchor) return;
        router.push(`/reviews/${type}/${anchor}`);
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <div className="space-y-1.5">
        <Label htmlFor="review-picker-type">Type</Label>
        <NativeSelect
          id="review-picker-type"
          value={type}
          onChange={(event) => setType(event.target.value)}
          className="w-[150px]"
        >
          {types.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="review-picker-date">Any date in the period</Label>
        <Input
          id="review-picker-date"
          type="date"
          value={anchor}
          onChange={(event) => setAnchor(event.target.value)}
          className="w-[170px]"
        />
      </div>
      <Button type="submit" variant="outline">
        Open review
      </Button>
    </form>
  );
}

export function DeleteReviewButton({
  id,
  redirectTo,
}: {
  id: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [removed, setRemoved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  if (removed) return null;

  const remove = () => {
    setError(null);
    startTransition(async () => {
      const result = await deleteReviewAction(id);
      if (result?.error) {
        setError(result.error);
        return;
      }
      setRemoved(true);
      if (redirectTo) router.push(redirectTo);
    });
  };

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setConfirming(true)}
        className="text-text-muted hover:text-danger"
      >
        Delete review
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px]">
      <span className="text-text-muted">Delete this review?</span>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        className="font-medium text-danger hover:underline disabled:opacity-50"
      >
        {pending ? "Deleting…" : "Delete"}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        disabled={pending}
        className="text-text-muted hover:text-text"
      >
        Cancel
      </button>
      {error ? (
        <span role="alert" className="text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function ReviewStartSheet({
  starts,
  types,
  defaultAnchor,
}: {
  starts: Array<{
    type: string;
    label: string;
    description: string;
    href: string;
    periodLabel: string;
    existing: boolean;
  }>;
  types: Array<{ value: string; label: string }>;
  defaultAnchor: string;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button type="button" size="sm">
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Start review
        </Button>
      }
      title="Start a review"
      description="Pick a period to reflect on."
    >
      <ul>
        {starts.map((start) => (
          <li
            key={start.type}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 py-3 first:pt-0 last:border-b-0"
          >
            <div className="min-w-0">
              <p className="text-[14px] font-medium leading-snug text-text">{start.label}</p>
              <p className="mt-0.5 text-[12px] text-text-muted">{start.description}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span className="text-[12px] tabular-nums text-text-muted">
                {start.periodLabel}
              </span>
              <Button asChild variant="outline" size="sm">
                <Link href={start.href} onClick={() => setOpen(false)}>
                  {start.existing ? "Open review" : "Start review"}
                </Link>
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-5 border-t border-border pt-4">
        <p className="mb-3 text-[12px] font-medium text-text-muted">Open another period</p>
        <ReviewPicker types={types} defaultAnchor={defaultAnchor} />
      </div>
    </ResponsiveSheet>
  );
}
