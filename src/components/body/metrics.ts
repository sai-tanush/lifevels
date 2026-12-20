export const BODY_METRIC_KEYS = [
  "weight",
  "bodyFat",
  "waist",
  "chest",
  "arm",
  "sleepHours",
  "steps",
] as const;

export type BodyMetricKey = (typeof BODY_METRIC_KEYS)[number];

export type BodyTargets = Partial<Record<BodyMetricKey, number>>;

export const BODY_TARGET_SETTING_KEYS: Record<BodyMetricKey, string> = {
  weight: "body.target.weight",
  bodyFat: "body.target.body_fat",
  waist: "body.target.waist",
  chest: "body.target.chest",
  arm: "body.target.arm",
  sleepHours: "body.target.sleep_hours",
  steps: "body.target.steps",
};

export const BODY_METRIC_FIELDS: Record<
  BodyMetricKey,
  {
    column: "weight" | "bodyFat" | "waist" | "chest" | "arm" | "sleepHours" | "steps";
    label: string;
    unit: string;
    step: number;
    min: number;
    max: number;
    integer?: boolean;
    placeholder: string;
  }
> = {
  weight: {
    column: "weight",
    label: "Weight",
    unit: "kg",
    step: 0.1,
    min: 20,
    max: 500,
    placeholder: "e.g. 72.4",
  },
  bodyFat: {
    column: "bodyFat",
    label: "Body fat",
    unit: "%",
    step: 0.1,
    min: 1,
    max: 80,
    placeholder: "e.g. 18.5",
  },
  waist: {
    column: "waist",
    label: "Waist",
    unit: "cm",
    step: 0.1,
    min: 10,
    max: 300,
    placeholder: "e.g. 82",
  },
  chest: {
    column: "chest",
    label: "Chest",
    unit: "cm",
    step: 0.1,
    min: 10,
    max: 300,
    placeholder: "e.g. 98",
  },
  arm: {
    column: "arm",
    label: "Arm",
    unit: "cm",
    step: 0.1,
    min: 5,
    max: 100,
    placeholder: "e.g. 34",
  },
  sleepHours: {
    column: "sleepHours",
    label: "Sleep",
    unit: "h",
    step: 0.1,
    min: 0,
    max: 24,
    placeholder: "e.g. 7.5",
  },
  steps: {
    column: "steps",
    label: "Steps",
    unit: "steps",
    step: 100,
    min: 0,
    max: 200_000,
    integer: true,
    placeholder: "e.g. 8500",
  },
};
