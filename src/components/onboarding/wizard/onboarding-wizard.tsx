"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, Sparkles, X } from "lucide-react";
import { BrandMark } from "@/components/lifeos/brand";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { parseAmount, paiseToRupees } from "@/lib/money";
import { ONBOARDING_SESSION_KEY } from "@/lib/tours";
import { TIMEZONE_OPTIONS, timezoneOptionGroups } from "@/lib/timezones";
import {
  BUDGET_SUGGESTIONS,
  DEFAULT_DAILY_QUEST_PREVIEW,
  GOAL_TEMPLATES,
  MAX_AREA_NAME_LENGTH,
  MAX_CUSTOM_AREAS,
  SEEDED_AREA_NAMES,
  TOTAL_WIZARD_STEPS,
  TRACKER_PRESETS,
  areaNameKey,
  customGoalDraft,
  findAreaMatch,
  isValidTimeZone,
  normalizeAreaName,
  suggestedBudgetPaise,
  templateToGoal,
  type AccountDraft,
  type GoalDraft,
  type OnboardingSummary,
} from "@/lib/onboarding-catalog";
import {
  finishOnboardingAction,
  loadSampleDataAction,
  saveStepAction,
  skipOnboardingAction,
} from "@/app/(onboarding)/welcome/actions";

type InitialAccount = {
  name: string;
  type: AccountDraft["type"];
  openingBalancePaise: number;
  last4: string;
  usePocket: boolean;
  pocketName: string;
  pocketAmountPaise: number;
};

type AccountForm = {
  name: string;
  type: AccountDraft["type"];
  openingBalance: string;
  last4: string;
  usePocket: boolean;
  pocketName: string;
  pocketAmount: string;
};

type CustomGoal = { title: string; target: string; unit: string };

export type OnboardingWizardProps = {
  firstName: string;
  avatarUrl: string | null;
  email: string;
  year: number;
  timezone: string;
  initialStep: number;
  summary: OnboardingSummary;
  databaseEmpty: boolean;
  hunterName: string;
  areas: Array<{ name: string; color: string }>;
  initialPresets: string[];
  initialScreenTime: boolean;
  existingGoalTitles: string[];
  initialAccounts: InitialAccount[];
  initialHunterEnabled: boolean;
};

const ACCOUNT_TYPES: Array<{ value: AccountDraft["type"]; label: string }> = [
  { value: "savings", label: "Savings" },
  { value: "current", label: "Current" },
  { value: "credit_card", label: "Credit card" },
  { value: "cash", label: "Cash" },
  { value: "wallet", label: "Wallet" },
  { value: "other", label: "Other" },
];

function toAccountForm(account: InitialAccount): AccountForm {
  return {
    name: account.name,
    type: account.type,
    openingBalance: account.openingBalancePaise
      ? String(paiseToRupees(account.openingBalancePaise))
      : "",
    last4: account.last4,
    usePocket: account.usePocket,
    pocketName: account.pocketName,
    pocketAmount: account.pocketAmountPaise ? String(paiseToRupees(account.pocketAmountPaise)) : "",
  };
}

function emptyAccount(): AccountForm {
  return {
    name: "",
    type: "savings",
    openingBalance: "",
    last4: "",
    usePocket: false,
    pocketName: "",
    pocketAmount: "",
  };
}

function amountToPaise(raw: string, allowEmpty = true): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    if (allowEmpty) return 0;
    throw new Error("Enter an amount, or leave it blank.");
  }
  const parsed = parseAmount(trimmed, { allowZero: true });
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.paise;
}

function areaColorVar(color: string): string {
  const known = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"];
  return `var(--area-${known.includes(color) ? color : "gray"})`;
}

export function OnboardingWizard(props: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = React.useState(Math.min(7, Math.max(1, props.initialStep)));
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [summary, setSummary] = React.useState(props.summary);

  const [timezone, setTimezone] = React.useState(props.timezone);
  const [detectedTimezone, setDetectedTimezone] = React.useState<string | null>(null);
  const timezoneTouched = React.useRef(false);

  React.useEffect(() => {
    try {
      const raw = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const detected =
        raw === "Asia/Calcutta" ? "Asia/Kolkata" : raw === "Asia/Katmandu" ? "Asia/Kathmandu" : raw;
      if (detected && isValidTimeZone(detected)) {
        setDetectedTimezone(detected);
        if (!timezoneTouched.current && props.timezone === "Asia/Kolkata") {
          setTimezone(detected);
        }
      }
    } catch {
      // keep the saved timezone
    }
  }, [props.timezone]);

  const initialCustomAreas = React.useMemo(
    () =>
      props.areas
        .map((area) => area.name)
        .filter((name) => !(SEEDED_AREA_NAMES as readonly string[]).includes(name)),
    [props.areas],
  );
  const [selectedAreas, setSelectedAreas] = React.useState<string[]>(() =>
    props.areas.map((area) => area.name),
  );
  const [customAreas, setCustomAreas] = React.useState<string[]>(initialCustomAreas);
  const [newArea, setNewArea] = React.useState("");
  const [areaError, setAreaError] = React.useState<string | null>(null);

  const [theme, setTheme] = React.useState(summary.theme);
  const [selectedTemplates, setSelectedTemplates] = React.useState<string[]>(() =>
    GOAL_TEMPLATES.filter((template) => props.existingGoalTitles.includes(template.title)).map(
      (template) => template.id,
    ),
  );
  const [customGoals, setCustomGoals] = React.useState<CustomGoal[]>([]);
  const [customTitle, setCustomTitle] = React.useState("");
  const [customTarget, setCustomTarget] = React.useState("");
  const [customUnit, setCustomUnit] = React.useState("times");

  const [selectedPresets, setSelectedPresets] = React.useState<string[]>(props.initialPresets);
  const [screenTime, setScreenTime] = React.useState(props.initialScreenTime);

  const [accounts, setAccounts] = React.useState<AccountForm[]>(() =>
    props.initialAccounts.map(toAccountForm),
  );
  const [monthlyIncome, setMonthlyIncome] = React.useState("");
  const [budgetLimits, setBudgetLimits] = React.useState<Record<string, string>>({});

  const [hunterEnabled, setHunterEnabled] = React.useState(props.initialHunterEnabled);
  const [playerName, setPlayerName] = React.useState(props.hunterName);

  const timezoneGroups = React.useMemo(() => {
    const extras: Array<{ value: string; label: string }> = [];
    if (detectedTimezone && !TIMEZONE_OPTIONS.some((option) => option.value === detectedTimezone)) {
      extras.push({ value: detectedTimezone, label: `${detectedTimezone} (detected)` });
    }
    if (
      !TIMEZONE_OPTIONS.some((option) => option.value === props.timezone) &&
      !extras.some((option) => option.value === props.timezone)
    ) {
      extras.push({ value: props.timezone, label: props.timezone });
    }
    return timezoneOptionGroups(extras);
  }, [detectedTimezone, props.timezone]);

  const updateIncomeSuggestions = (raw: string) => {
    setMonthlyIncome(raw);
    const parsedResult = raw.trim() ? parseAmount(raw) : null;
    const parsed = parsedResult?.ok ? parsedResult.paise : null;
    if (parsed == null || parsed <= 0) {
      setBudgetLimits({});
      return;
    }
    const next: Record<string, string> = {};
    for (const suggestion of BUDGET_SUGGESTIONS) {
      next[suggestion.categoryName] = String(
        Math.round(suggestedBudgetPaise(parsed, suggestion.percent) / 100),
      );
    }
    setBudgetLimits(next);
  };

  const buildPayload = (stepNumber: number): unknown => {
    switch (stepNumber) {
      case 1:
        return { timezone };
      case 2: {
        const selected = selectedAreas.map(normalizeAreaName).filter(Boolean);
        const selectedKeys = new Set(selected.map(areaNameKey));
        const custom = customAreas
          .map(normalizeAreaName)
          .filter((name) => Boolean(name) && selectedKeys.has(areaNameKey(name)));
        return { selected, custom };
      }
      case 3: {
        const goals: GoalDraft[] = [];
        for (const id of selectedTemplates) {
          const template = GOAL_TEMPLATES.find((item) => item.id === id);
          if (template) goals.push(templateToGoal(template, props.year));
        }
        for (const goal of customGoals) {
          const target = Number(goal.target);
          if (!goal.title.trim() || !Number.isFinite(target) || target <= 0) continue;
          goals.push(
            customGoalDraft(
              { title: goal.title, targetValue: target, unit: goal.unit },
              props.year,
            ),
          );
        }
        return { year: props.year, theme, goals: goals.slice(0, 3) };
      }
      case 4:
        return { presets: selectedPresets, screenTime };
      case 5: {
        const accountPayload: AccountDraft[] = [];
        for (const account of accounts) {
          const name = account.name.trim();
          if (!name) continue;
          const last4 = account.last4.trim();
          if (last4 && !/^\d{4}$/.test(last4)) {
            throw new Error("Last 4 digits must be four numbers.");
          }
          accountPayload.push({
            name,
            type: account.type,
            openingBalancePaise: amountToPaise(account.openingBalance),
            last4: last4 || null,
            pocket:
              account.usePocket && account.pocketName.trim()
                ? {
                    name: account.pocketName.trim(),
                    amountPaise: amountToPaise(account.pocketAmount),
                  }
                : null,
          });
        }
        const budgets = BUDGET_SUGGESTIONS.flatMap((suggestion) => {
          const limit = amountToPaise(budgetLimits[suggestion.categoryName] ?? "");
          if (!(limit > 0)) return [];
          return [{ categoryName: suggestion.categoryName, limitPaise: limit }];
        });
        return { accounts: accountPayload, budgets };
      }
      case 6:
        return { enabled: hunterEnabled, playerName: playerName.trim() };
      default:
        return {};
    }
  };

  const run = async (work: () => Promise<void>) => {
    if (pending) return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Try again.");
    } finally {
      setPending(false);
    }
  };

  const goNext = () =>
    run(async () => {
      if (step === 2) {
        const tooLong = selectedAreas.some(
          (name) => normalizeAreaName(name).length > MAX_AREA_NAME_LENGTH,
        );
        if (tooLong) throw new Error("Keep it under 60 characters.");
      }
      if (step === 6) {
        const payload = buildPayload(6);
        const result = await saveStepAction(6, payload);
        if (!result.ok) throw new Error(result.error);
        setSummary(result.summary);
        setStep(7);
        return;
      }
      if (step >= 1 && step <= 5) {
        const payload = buildPayload(step);
        const result = await saveStepAction(step, payload);
        if (!result.ok) throw new Error(result.error);
        setSummary(result.summary);
        setNotice(result.notice ?? null);
        setStep(step + 1);
      }
    });

  const goBack = () => {
    setError(null);
    setStep((current) => Math.max(1, current - 1));
  };

  const markSessionFinished = () => {
    try {
      window.sessionStorage.setItem(ONBOARDING_SESSION_KEY, "1");
    } catch {
      // ignore unavailable storage
    }
  };

  const skip = () =>
    run(async () => {
      const result = await skipOnboardingAction();
      if (!result.ok) throw new Error(result.error);
      markSessionFinished();
      router.push("/dashboard");
      router.refresh();
    });

  const finish = (tour: boolean) =>
    run(async () => {
      const result = await finishOnboardingAction();
      if (!result.ok) throw new Error(result.error);
      markSessionFinished();
      router.push(tour ? "/dashboard?tour=dashboard" : "/dashboard");
      router.refresh();
    });

  const startWithSample = () =>
    run(async () => {
      const result = await loadSampleDataAction();
      if (!result.ok) throw new Error(result.error);
      markSessionFinished();
      router.push("/dashboard");
      router.refresh();
    });

  const toggleValue = (list: string[], value: string, set: (next: string[]) => void) => {
    set(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  };

  const toggleArea = (name: string) => {
    setError(null);
    setAreaError(null);
    setSelectedAreas((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    );
  };

  const removeCustomArea = (name: string) => {
    setError(null);
    setAreaError(null);
    setCustomAreas((current) => current.filter((item) => item !== name));
    setSelectedAreas((current) => current.filter((item) => item !== name));
  };

  const addCustomArea = () => {
    const name = normalizeAreaName(newArea);
    if (!name) return;
    if (name.length > MAX_AREA_NAME_LENGTH) {
      setAreaError("Keep it under 60 characters.");
      return;
    }
    const allChips = [...(SEEDED_AREA_NAMES as readonly string[]), ...customAreas];
    const existing = findAreaMatch(allChips, name);
    if (existing) {
      if (!selectedAreas.includes(existing)) {
        setSelectedAreas((current) => [...current, existing]);
      }
      setAreaError("That area is already in the list.");
      setNewArea("");
      return;
    }
    if (customAreas.length >= MAX_CUSTOM_AREAS) {
      setAreaError("You can add up to 12 custom areas.");
      return;
    }
    setCustomAreas((current) => [...current, name]);
    setSelectedAreas((current) => [...current, name]);
    setNewArea("");
    setAreaError(null);
  };

  const addCustomGoal = () => {
    const title = customTitle.trim();
    const target = Number(customTarget);
    if (!title) {
      setError("Add a title for your custom goal.");
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      setError("Enter a target greater than zero.");
      return;
    }
    if (selectedTemplates.length + customGoals.length >= 3) {
      setError("Pick up to three yearly goals.");
      return;
    }
    setError(null);
    setCustomGoals((current) => [
      ...current,
      { title, target: String(target), unit: customUnit || "times" },
    ]);
    setCustomTitle("");
    setCustomTarget("");
    setCustomUnit("times");
  };

  const totalGoals = selectedTemplates.length + customGoals.length;

  const content = (() => {
    if (step === 1) {
      return (
        <div className="space-y-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-bg-muted text-[13px] font-medium text-text-muted">
              {props.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={props.avatarUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span aria-hidden="true">{props.firstName.slice(0, 1).toUpperCase()}</span>
              )}
            </span>
            <div className="min-w-0">
              <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.02em] text-text">
                Welcome, {props.firstName}
              </h1>
              <p className="mt-0.5 truncate text-[13px] text-text-muted" title={props.email}>
                {props.email}
              </p>
            </div>
          </div>
          <p className="text-[14px] leading-relaxed text-text">
            Lifevels keeps your goals, days, money and training in one calm place.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="wizard-timezone">Timezone</Label>
            <NativeSelect
              id="wizard-timezone"
              value={timezone}
              disabled={pending}
              onChange={(event) => {
                timezoneTouched.current = true;
                setTimezone(event.target.value);
              }}
            >
              {timezoneGroups.map((group) => (
                <optgroup key={group.group} label={group.group}>
                  {group.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </NativeSelect>
            <p className="text-[12px] text-text-muted">
              Dates and &ldquo;today&rdquo; use this timezone. You can change it later.
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-[12px] font-medium text-text-muted">Currency</p>
            <p className="text-[14px] tabular-nums text-text">₹ INR</p>
          </div>

          {props.databaseEmpty ? (
            <div className="border-t border-border pt-5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={startWithSample}
                disabled={pending}
                className="h-11 lg:h-9"
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {pending ? "Loading…" : "Explore with sample data first"}
              </Button>
              <p className="mt-2 text-[12px] text-text-muted">
                A small invented planner you can reset anytime.
              </p>
            </div>
          ) : null}
        </div>
      );
    }

    if (step === 2) {
      const allChips = [...(SEEDED_AREA_NAMES as readonly string[]), ...customAreas];
      const colorByName = new Map(props.areas.map((area) => [area.name, area.color]));
      const areaMessage =
        normalizeAreaName(newArea).length > MAX_AREA_NAME_LENGTH
          ? "Keep it under 60 characters."
          : areaError;
      return (
        <div className="space-y-6">
          <StepHeading
            title="Which areas matter this year?"
            description="Tap to keep. Unselected areas are hidden from your planner."
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Life areas">
            {allChips.map((name) => {
              const selected = selectedAreas.includes(name);
              const isCustom = customAreas.includes(name);
              return (
                <div
                  key={name}
                  className={cn(
                    "inline-flex min-h-11 items-stretch rounded-md border transition-colors duration-150 ease-out lg:min-h-9",
                    selected
                      ? "border-accent bg-bg-muted text-text"
                      : "border-border bg-bg text-text-muted hover:bg-bg-subtle hover:text-text",
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleArea(name)}
                    disabled={pending}
                    className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 lg:min-h-9"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: areaColorVar(colorByName.get(name) ?? "gray") }}
                      aria-hidden="true"
                    />
                    {name}
                    {selected ? (
                      <Check
                        className="h-3.5 w-3.5 text-accent-text"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                  {isCustom ? (
                    <button
                      type="button"
                      aria-label={`Remove ${name}`}
                      onClick={() => removeCustomArea(name)}
                      disabled={pending}
                      className="flex w-9 items-center justify-center rounded-r-md border-l border-border text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="space-y-2">
            <Label htmlFor="wizard-new-area">Add your own</Label>
            <div className="flex gap-2">
              <Input
                id="wizard-new-area"
                value={newArea}
                maxLength={MAX_AREA_NAME_LENGTH}
                placeholder="e.g. Creativity"
                disabled={pending}
                onChange={(event) => {
                  setNewArea(event.target.value);
                  if (areaError) setAreaError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addCustomArea();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                onClick={addCustomArea}
                disabled={pending || !newArea.trim()}
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Add
              </Button>
            </div>
            {areaMessage ? (
              <p role="alert" className="text-[12px] text-danger">
                {areaMessage}
              </p>
            ) : null}
          </div>
        </div>
      );
    }

    if (step === 3) {
      const selectedList = [
        ...selectedTemplates.map((id) => ({
          key: id,
          title: GOAL_TEMPLATES.find((template) => template.id === id)?.title ?? id,
          onRemove: () => setSelectedTemplates((current) => current.filter((item) => item !== id)),
        })),
        ...customGoals.map((goal, index) => ({
          key: `custom-${index}`,
          title: `${goal.title} · ${goal.target} ${goal.unit}`,
          onRemove: () => setCustomGoals((current) => current.filter((_, i) => i !== index)),
        })),
      ];
      return (
        <div className="space-y-7">
          <StepHeading
            title={`Your ${props.year}`}
            description="One line for the year, then pick one to three goals."
          />
          <div className="space-y-1.5">
            <Label htmlFor="wizard-theme">Theme for the year</Label>
            <Input
              id="wizard-theme"
              value={theme}
              maxLength={200}
              placeholder="e.g. Build quietly, compound daily."
              disabled={pending}
              onChange={(event) => setTheme(event.target.value)}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[12px] font-medium text-text-muted">Yearly goals</p>
              <span className="text-[12px] tabular-nums text-text-muted">{totalGoals} of 3</span>
            </div>
            <div className="grid gap-2 @min-[520px]:grid-cols-2">
              {GOAL_TEMPLATES.map((template) => {
                const selected = selectedTemplates.includes(template.id);
                const disabled = pending || (!selected && totalGoals >= 3);
                return (
                  <button
                    key={template.id}
                    type="button"
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() =>
                      toggleValue(selectedTemplates, template.id, setSelectedTemplates)
                    }
                    className={cn(
                      "flex min-h-11 items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-[13px] transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 lg:min-h-9",
                      selected
                        ? "border-accent bg-bg-muted text-text"
                        : "border-border bg-bg text-text hover:bg-bg-subtle",
                    )}
                  >
                    <span className="min-w-0 truncate">{template.title}</span>
                    {selected ? (
                      <Check
                        className="h-4 w-4 shrink-0 text-accent-text"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
            {selectedList.length > 0 ? (
              <ul className="divide-y divide-border pt-2">
                {selectedList.map((goal) => (
                  <li
                    key={goal.key}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-[13px]"
                  >
                    <span className="min-w-0 truncate text-text">{goal.title}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${goal.title}`}
                      onClick={goal.onRemove}
                      disabled={pending}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text lg:h-9 lg:w-9"
                    >
                      <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <p className="text-[12px] font-medium text-text-muted">Or add a custom goal</p>
            <div className="space-y-1.5">
              <Label htmlFor="wizard-custom-title">Custom goal</Label>
              <Input
                id="wizard-custom-title"
                value={customTitle}
                maxLength={200}
                placeholder="e.g. Finish a half marathon"
                disabled={pending || totalGoals >= 3}
                onChange={(event) => setCustomTitle(event.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="wizard-custom-target">Target</Label>
                <Input
                  id="wizard-custom-target"
                  inputMode="decimal"
                  value={customTarget}
                  placeholder="12"
                  disabled={pending || totalGoals >= 3}
                  onChange={(event) => setCustomTarget(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wizard-custom-unit">Unit</Label>
                <Input
                  id="wizard-custom-unit"
                  value={customUnit}
                  maxLength={24}
                  disabled={pending || totalGoals >= 3}
                  onChange={(event) => setCustomUnit(event.target.value)}
                />
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={addCustomGoal}
              disabled={pending || totalGoals >= 3 || !customTitle.trim()}
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Add goal
            </Button>
          </div>
        </div>
      );
    }

    if (step === 4) {
      return (
        <div className="space-y-6">
          <StepHeading
            title="What do you want to track?"
            description="Small daily and weekly habits. Pick what fits, skip the rest."
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Trackers">
            {TRACKER_PRESETS.map((preset) => {
              const selected = selectedPresets.includes(preset.id);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={pending}
                  onClick={() => toggleValue(selectedPresets, preset.id, setSelectedPresets)}
                  className={cn(
                    "inline-flex min-h-11 flex-col items-start justify-center rounded-md border px-3 py-1.5 text-left transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-9",
                    selected
                      ? "border-accent bg-bg-muted text-text"
                      : "border-border bg-bg text-text hover:bg-bg-subtle",
                  )}
                >
                  <span className="flex items-center gap-2 text-[13px] font-medium">
                    {preset.label}
                    {selected ? (
                      <Check
                        className="h-3.5 w-3.5 text-accent-text"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : null}
                  </span>
                  <span className="text-[11px] text-text-muted">{preset.hint}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-start justify-between gap-4 border-t border-border pt-5">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-text">Screen time limits</p>
              <p className="mt-0.5 text-[12px] text-text-muted">
                Daily caps for YouTube, Instagram and short videos.
              </p>
            </div>
            <Switch
              checked={screenTime}
              onCheckedChange={setScreenTime}
              ariaLabel="Screen time limits"
              disabled={pending}
            />
          </div>
        </div>
      );
    }

    if (step === 5) {
      const incomeResult = monthlyIncome.trim() ? parseAmount(monthlyIncome) : null;
      const incomePaise = incomeResult?.ok ? incomeResult.paise : null;
      const showBudgets = incomePaise != null && incomePaise > 0;
      return (
        <div className="space-y-7">
          <StepHeading
            title="Money, simply"
            description="Add your accounts and a rough monthly plan. Everything here is optional."
          />

          <div className="space-y-4">
            {accounts.map((account, index) => (
              <div key={index} className="space-y-3 border-b border-border pb-5 last:border-b-0">
                <div className="flex items-center justify-between">
                  <p className="text-[12px] font-medium text-text-muted">Account {index + 1}</p>
                  <button
                    type="button"
                    aria-label={`Remove account ${index + 1}`}
                    disabled={pending}
                    onClick={() => setAccounts((current) => current.filter((_, i) => i !== index))}
                    className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text lg:h-9 lg:w-9"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
                <div className="grid gap-3 @min-[520px]:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`wizard-account-name-${index}`}>Account name</Label>
                    <Input
                      id={`wizard-account-name-${index}`}
                      value={account.name}
                      placeholder="e.g. Main savings"
                      disabled={pending}
                      onChange={(event) =>
                        setAccounts((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, name: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`wizard-account-type-${index}`}>Type</Label>
                    <NativeSelect
                      id={`wizard-account-type-${index}`}
                      value={account.type}
                      disabled={pending}
                      onChange={(event) =>
                        setAccounts((current) =>
                          current.map((item, i) =>
                            i === index
                              ? { ...item, type: event.target.value as AccountForm["type"] }
                              : item,
                          ),
                        )
                      }
                    >
                      {ACCOUNT_TYPES.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`wizard-account-balance-${index}`}>Opening balance (₹)</Label>
                    <Input
                      id={`wizard-account-balance-${index}`}
                      inputMode="decimal"
                      value={account.openingBalance}
                      placeholder="0"
                      disabled={pending}
                      onChange={(event) =>
                        setAccounts((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, openingBalance: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`wizard-account-last4-${index}`}>
                      Last 4 digits (optional)
                    </Label>
                    <Input
                      id={`wizard-account-last4-${index}`}
                      inputMode="numeric"
                      maxLength={4}
                      value={account.last4}
                      placeholder="1234"
                      disabled={pending}
                      onChange={(event) =>
                        setAccounts((current) =>
                          current.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  last4: event.target.value.replace(/\D/g, "").slice(0, 4),
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </div>
                </div>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[13px] text-text">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--accent-solid)]"
                    checked={account.usePocket}
                    disabled={pending}
                    onChange={(event) =>
                      setAccounts((current) =>
                        current.map((item, i) =>
                          i === index ? { ...item, usePocket: event.target.checked } : item,
                        ),
                      )
                    }
                  />
                  <span>
                    <span className="block font-medium">Money held for someone else?</span>
                    <span className="block text-[12px] text-text-muted">
                      Keep it as a separate Part inside this account.
                    </span>
                  </span>
                </label>
                {account.usePocket ? (
                  <div className="grid gap-3 pl-7 @min-[520px]:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={`wizard-pocket-name-${index}`}>What is it for?</Label>
                      <Input
                        id={`wizard-pocket-name-${index}`}
                        value={account.pocketName}
                        placeholder="e.g. Friends trip fund"
                        disabled={pending}
                        onChange={(event) =>
                          setAccounts((current) =>
                            current.map((item, i) =>
                              i === index ? { ...item, pocketName: event.target.value } : item,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`wizard-pocket-amount-${index}`}>Amount held (₹)</Label>
                      <Input
                        id={`wizard-pocket-amount-${index}`}
                        inputMode="decimal"
                        value={account.pocketAmount}
                        placeholder="0"
                        disabled={pending}
                        onChange={(event) =>
                          setAccounts((current) =>
                            current.map((item, i) =>
                              i === index ? { ...item, pocketAmount: event.target.value } : item,
                            ),
                          )
                        }
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              onClick={() => setAccounts((current) => [...current, emptyAccount()])}
              disabled={pending}
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Add account
            </Button>
          </div>

          <div className="space-y-4 border-t border-border pt-5">
            <div className="space-y-1.5">
              <Label htmlFor="wizard-income">Monthly income (₹, optional)</Label>
              <Input
                id="wizard-income"
                inputMode="decimal"
                value={monthlyIncome}
                placeholder="e.g. 80000"
                disabled={pending}
                onChange={(event) => updateIncomeSuggestions(event.target.value)}
              />
              <p className="text-[12px] text-text-muted">
                We&rsquo;ll suggest budgets for the main expense categories. Edit any of them.
              </p>
            </div>
            {showBudgets ? (
              <div className="space-y-3">
                <p className="text-[12px] font-medium text-text-muted">Suggested monthly budgets</p>
                <div className="grid gap-3 @min-[520px]:grid-cols-2">
                  {BUDGET_SUGGESTIONS.map((suggestion) => (
                    <div key={suggestion.categoryName} className="space-y-1.5">
                      <Label htmlFor={`wizard-budget-${suggestion.categoryName}`}>
                        {suggestion.categoryName} ({suggestion.percent}%)
                      </Label>
                      <Input
                        id={`wizard-budget-${suggestion.categoryName}`}
                        aria-label={`${suggestion.categoryName} budget (₹)`}
                        inputMode="decimal"
                        value={budgetLimits[suggestion.categoryName] ?? ""}
                        disabled={pending}
                        onChange={(event) =>
                          setBudgetLimits((current) => ({
                            ...current,
                            [suggestion.categoryName]: event.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      );
    }

    if (step === 6) {
      return (
        <div className="space-y-7">
          <StepHeading
            title="Hunter System"
            description="A light game layer for training: quests, XP and ranks."
          />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-text">Turn on Hunter System</p>
              <p className="mt-0.5 text-[12px] text-text-muted">
                Shows Gym in navigation and on the dashboard.
              </p>
            </div>
            <Switch
              checked={hunterEnabled}
              onCheckedChange={setHunterEnabled}
              ariaLabel="Turn on Hunter System"
              disabled={pending}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="wizard-hunter-name">Player name</Label>
            <Input
              id="wizard-hunter-name"
              value={playerName}
              maxLength={40}
              disabled={pending}
              onChange={(event) => setPlayerName(event.target.value)}
            />
          </div>

          <p className="rounded-md bg-bg-subtle px-3 py-3 text-[13px] text-text-muted">
            {hunterEnabled
              ? DEFAULT_DAILY_QUEST_PREVIEW
              : "Hunter System is off. You can turn it back on later in Settings → Preferences."}
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-7">
        <StepHeading
          title="All set"
          description="Here is what your planner now has. You can change any of it later."
        />
        <dl className="divide-y divide-border border-y border-border text-[13px]">
          <SummaryRow label="Areas" value={summary.areas.join(", ") || "None"} />
          <SummaryRow label="Theme" value={summary.theme || "Not set yet"} />
          <SummaryRow
            label="Yearly goals"
            value={
              summary.goals.length > 0
                ? summary.goals.join(" · ")
                : "None yet — add some from Goals."
            }
          />
          <SummaryRow label="Trackers" value={summary.trackers.join(", ") || "None"} />
          <SummaryRow
            label="Accounts & budgets"
            value={
              [
                summary.accounts.length > 0 ? summary.accounts.join(", ") : null,
                summary.budgets.length > 0
                  ? `${summary.budgets.length} budget${summary.budgets.length === 1 ? "" : "s"}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ") || "None yet"
            }
          />
          <SummaryRow
            label="Hunter System"
            value={
              summary.hunterEnabled
                ? `On · ${summary.hunterName || "Hunter"}`
                : "Off · hidden from navigation"
            }
          />
        </dl>
        <p className="text-[13px] text-text-muted">
          Start with the dashboard, or take a quick tour of the main pages.
        </p>
      </div>
    );
  })();

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-4 md:px-6">
        <header className="flex w-full items-center justify-between gap-4 pb-2 pr-12 pt-[calc(1.25rem+env(safe-area-inset-top))] md:pr-0 md:pt-10">
          <span className="flex items-center gap-2">
            <BrandMark />
            <span className="text-[13px] font-semibold tracking-[-0.01em] text-text">Lifevels</span>
          </span>
          <button
            type="button"
            onClick={skip}
            disabled={pending}
            className="inline-flex min-h-11 items-center text-[13px] text-text-muted underline-offset-4 transition-colors duration-150 ease-out hover:text-text hover:underline disabled:opacity-50 lg:min-h-9"
          >
            Skip setup
          </button>
        </header>

        <div className="w-full">
          <div className="flex items-baseline justify-between gap-3 text-[12px] text-text-muted">
            <span className="tabular-nums">
              Step {step} of {TOTAL_WIZARD_STEPS}
            </span>
            <span>{Math.round((step / TOTAL_WIZARD_STEPS) * 100)}%</span>
          </div>
          <ProgressBar
            value={step}
            max={TOTAL_WIZARD_STEPS}
            hideLabel
            label={`Setup progress: step ${step} of ${TOTAL_WIZARD_STEPS}`}
            size="thin"
            className="mt-1.5"
          />
        </div>

        <main className="w-full pb-8 pt-8 md:pb-8 md:pt-10">
          <div key={step} className="page-enter">
            {content}
          </div>
          {notice ? (
            <p role="status" className="mt-5 text-[13px] leading-snug text-text-muted">
              {notice}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="mt-5 text-[13px] text-danger">
              {error}
            </p>
          ) : null}
        </main>

        <footer className="sticky bottom-0 z-20 -mx-4 mt-auto border-t border-border bg-bg md:static md:mx-0 md:mt-0">
          <div className="flex w-full items-center justify-between gap-3 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-0 md:py-4">
            {step < 7 ? (
              <>
                {step > 1 ? (
                  <Button type="button" variant="ghost" onClick={goBack} disabled={pending}>
                    Back
                  </Button>
                ) : (
                  <span aria-hidden="true" />
                )}
                <Button type="button" onClick={goNext} disabled={pending} aria-busy={pending}>
                  {pending ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : null}
                  {pending ? "Saving…" : "Next"}
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => finish(true)}
                  disabled={pending}
                >
                  Take a quick tour
                </Button>
                <Button type="button" onClick={() => finish(false)} disabled={pending}>
                  Open dashboard
                </Button>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

function StepHeading({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.02em] text-text">
        {title}
      </h1>
      <p className="mt-1.5 text-pretty text-[13px] leading-relaxed text-text-muted">
        {description}
      </p>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 py-3">
      <dt className="text-text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-text">{value}</dd>
    </div>
  );
}
