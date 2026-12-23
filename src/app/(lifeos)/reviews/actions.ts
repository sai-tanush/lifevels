"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { withActivity } from "@/server/admin/activity/record";
import type { ReviewAnswers } from "@/server/db/schema";
import { award } from "@/server/gamification/award";
import {
  REVIEW_TEMPLATES,
  deleteReview,
  isReviewType,
  reviewPeriod,
  saveReview,
} from "@/server/services/reviews";

const reviewFormSchema = z.object({
  type: z.string(),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function saveReviewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = reviewFormSchema.safeParse({
    type: String(formData.get("type") ?? ""),
    periodStart: String(formData.get("periodStart") ?? ""),
  });
  if (!parsed.success || !isReviewType(parsed.data.type)) {
    return { error: "Unknown review type." };
  }

  const type = parsed.data.type;
  const period = reviewPeriod(type, parsed.data.periodStart);
  const template = REVIEW_TEMPLATES[type];
  const answers: ReviewAnswers = {};
  for (const prompt of template.prompts) {
    const value = String(formData.get(prompt.key) ?? "").trim();
    if (value) answers[prompt.key] = value;
  }
  if (Object.keys(answers).length === 0) {
    return { error: "Write at least one answer before saving." };
  }

  try {
    const review = await withActivity("review.saved", () => saveReview(type, period, answers));
    await award({ module: "reviews", sourceId: review.id, reason: "review.saved" });
  } catch {
    return { error: "Could not save the review. Try again." };
  }

  revalidatePath("/reviews");
  revalidatePath(`/reviews/${type}/${period.start}`);
  revalidatePath("/dashboard");
  return { success: "Review saved." };
}

export async function deleteReviewAction(id: string): Promise<{ ok?: true; error?: string }> {
  if (!id) return { error: "Missing review." };
  try {
    await withActivity("review.deleted", () => deleteReview(id));
    revalidatePath("/reviews");
    revalidatePath("/reviews/[type]/[periodStart]", "page");
    return { ok: true };
  } catch {
    return { error: "Could not delete the review." };
  }
}
