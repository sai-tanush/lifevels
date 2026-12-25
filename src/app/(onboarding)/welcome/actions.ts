"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { FIN_ACCOUNT_TYPES } from "@/server/db/schema";
import {
  OnboardingActionError,
  completeOnboarding,
  completeStep,
  getOnboardingSummary,
  loadSampleData,
  resetUserData,
  saveAreasStep,
  saveGoalsStep,
  saveHunterStep,
  saveMoneyStep,
  saveTrackersStep,
  saveWelcomeStep,
  skipOnboarding,
} from "@/server/services/onboarding";
import type { OnboardingSummary } from "@/lib/onboarding-catalog";
import { MAX_AMOUNT_PAISE } from "@/lib/money";
import { friendlyValidationMessage } from "@/lib/validation-messages";

export type SaveStepResult =
  { ok: true; summary: OnboardingSummary; notice?: string } | { ok: false; error: string };

export type SimpleResult = { ok: true } | { ok: false; error: string };

const welcomeSchema = z.object({
  timezone: z.string().trim().min(1).max(80),
});

const areasSchema = z.object({
  selected: z.array(z.string().trim().min(1).max(60)).max(30),
  custom: z.array(z.string().trim().min(1).max(60)).max(12, "You can add up to 12 custom areas."),
});

const goalDraftSchema = z.object({
  title: z.string().trim().min(1, "Add a goal title.").max(200),
  targetValue: z.number().finite().positive("Goal target must be more than zero."),
  unit: z.string().trim().max(24),
  metricSource: z.string().trim().max(120).nullable(),
  areaName: z.string().trim().max(60).nullable(),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const goalsSchema = z.object({
  year: z.number().int().min(2024).max(2100),
  theme: z.string().trim().max(200),
  goals: z.array(goalDraftSchema).max(3, "Pick up to three yearly goals."),
});

const trackersSchema = z.object({
  presets: z.array(z.string().trim().min(1).max(40)).max(20),
  screenTime: z.boolean(),
});

const accountSchema = z.object({
  name: z.string().trim().min(1, "Name each account.").max(60),
  type: z.enum(FIN_ACCOUNT_TYPES),
  openingBalancePaise: z
    .number()
    .int()
    .min(0, "Amount can't be negative.")
    .max(MAX_AMOUNT_PAISE, "That amount is too large."),
  last4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Last 4 digits must be four numbers.")
    .nullable()
    .optional(),
  pocket: z
    .object({
      name: z.string().trim().min(1).max(60),
      amountPaise: z
        .number()
        .int()
        .min(0, "Amount can't be negative.")
        .max(MAX_AMOUNT_PAISE, "That amount is too large."),
    })
    .nullable()
    .optional(),
});

const moneySchema = z.object({
  accounts: z.array(accountSchema).max(12),
  budgets: z
    .array(
      z.object({
        categoryName: z.string().trim().min(1).max(60),
        limitPaise: z
          .number()
          .int()
          .min(0, "Amount can't be negative.")
          .max(MAX_AMOUNT_PAISE, "That amount is too large."),
      }),
    )
    .max(30),
});

const hunterSchema = z.object({
  enabled: z.boolean(),
  playerName: z.string().trim().max(40),
});

function revalidateAll() {
  revalidatePath("/", "layout");
}

function errorMessage(error: unknown): string {
  if (error instanceof z.ZodError) {
    return friendlyValidationMessage(error, {
      fallback: "Check the details and try again.",
      labels: {
        custom: "Custom areas",
        selected: "Areas",
        accounts: "Accounts",
        budgets: "Budgets",
      },
    });
  }
  if (error instanceof OnboardingActionError) {
    return error.message;
  }
  console.error("[onboarding] action failed:", error);
  return "Could not save this step. Try again.";
}

function keptAreasNotice(names: string[]): string {
  const list = names.join(", ");
  return `Kept ${list} because ${names.length === 1 ? "it still has" : "they still have"} content attached.`;
}

export async function saveStepAction(step: number, payload: unknown): Promise<SaveStepResult> {
  try {
    let notice: string | undefined;
    switch (step) {
      case 1: {
        const data = welcomeSchema.parse(payload);
        await saveWelcomeStep(data);
        break;
      }
      case 2: {
        const data = areasSchema.parse(payload);
        const result = await saveAreasStep(data);
        if (result.keptAreas.length > 0) notice = keptAreasNotice(result.keptAreas);
        break;
      }
      case 3: {
        const data = goalsSchema.parse(payload);
        await saveGoalsStep(data);
        break;
      }
      case 4: {
        const data = trackersSchema.parse(payload);
        await saveTrackersStep(data);
        break;
      }
      case 5: {
        const data = moneySchema.parse(payload);
        await saveMoneyStep(data);
        break;
      }
      case 6: {
        const data = hunterSchema.parse(payload);
        await saveHunterStep(data);
        break;
      }
      default:
        return { ok: false, error: "Unknown setup step." };
    }
    if (step >= 1 && step <= 6) await completeStep(step);
    revalidateAll();
    return { ok: true, summary: await getOnboardingSummary(), ...(notice ? { notice } : {}) };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function skipOnboardingAction(): Promise<SimpleResult> {
  try {
    await skipOnboarding();
    revalidateAll();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function finishOnboardingAction(): Promise<SimpleResult> {
  try {
    await completeOnboarding();
    revalidateAll();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function loadSampleDataAction(): Promise<SimpleResult> {
  try {
    const result = await loadSampleData();
    if (!result.ok) return { ok: false, error: result.error ?? "Could not load sample data." };
    revalidateAll();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function startFreshAction(): Promise<SimpleResult> {
  try {
    await resetUserData();
    revalidateAll();
    return { ok: true };
  } catch (error) {
    if (error instanceof OnboardingActionError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: errorMessage(error) };
  }
}
