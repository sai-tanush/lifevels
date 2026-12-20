export const LEARNING_TYPE_OPTIONS = ["course", "book", "topic", "project"] as const;
export const LEARNING_STATUS_OPTIONS = ["planned", "in_progress", "completed", "dropped"] as const;

export type LearningTypeValue = (typeof LEARNING_TYPE_OPTIONS)[number];
export type LearningStatusValue = (typeof LEARNING_STATUS_OPTIONS)[number];

export const TYPE_LABELS: Record<string, string> = {
  course: "Course",
  book: "Book",
  topic: "Topic",
  project: "Project",
};

export const STATUS_LABELS: Record<string, string> = {
  planned: "Planned",
  in_progress: "In progress",
  completed: "Done",
  dropped: "Dropped",
};

export const BOARD_STATUSES: { status: LearningStatusValue; label: string }[] = [
  { status: "planned", label: "Planned" },
  { status: "in_progress", label: "In progress" },
  { status: "completed", label: "Done" },
];

export const ITEM_STATUS_FORM_OPTIONS: { value: LearningStatusValue; label: string }[] = [
  { value: "planned", label: "Planned" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Done" },
  { value: "dropped", label: "Dropped" },
];

export function formatHours(minutes: number): string {
  if (!(minutes > 0)) return "0 h";
  if (minutes < 1) return "<1 min";
  const rounded = Math.round(minutes);
  if (rounded < 60)
    return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(rounded)} min`;
  const hours = minutes / 60;
  return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(hours)} h`;
}

export function formatMinutesHours(minutes: number): string {
  if (!(minutes > 0)) return "0 min";
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} h`;
  return `${hours} h ${mins} min`;
}

export function shortDateLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  })
    .format(new Date(Date.UTC(year, month - 1, day)))
    .replace(".", "");
}
