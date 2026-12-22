/** Inserts a transcript at the saved cursor, keeping existing typed text. */

export type InsertContext = {
  before: string;
  after: string;
};

export function captureInsertContext(
  value: string,
  selectionStart: number | null | undefined,
  selectionEnd: number | null | undefined,
): InsertContext {
  const length = value.length;
  const rawStart = typeof selectionStart === "number" ? selectionStart : length;
  const rawEnd = typeof selectionEnd === "number" ? selectionEnd : rawStart;
  const start = Math.max(0, Math.min(length, Math.min(rawStart, rawEnd)));
  const end = Math.max(start, Math.min(length, Math.max(rawStart, rawEnd)));
  return { before: value.slice(0, start), after: value.slice(end) };
}

export function normalizeTranscript(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function insertTranscriptAtContext(context: InsertContext | null, transcript: string): string {
  const clean = normalizeTranscript(transcript);
  if (!context) return clean;
  if (!clean) return `${context.before}${context.after}`;
  const needsLeadingSpace = context.before.length > 0 && !/\s$/.test(context.before);
  const needsTrailingSpace =
    context.after.length > 0 && !/^\s/.test(context.after) && !/^[.,!?;:)]/.test(context.after);
  return `${context.before}${needsLeadingSpace ? " " : ""}${clean}${
    needsTrailingSpace ? " " : ""
  }${context.after}`;
}

/** Maps a voice language selection to a browser SpeechRecognition language tag. */
export function browserSpeechLanguage(
  language: "auto" | "en" | "hi",
  override: string | undefined,
): string {
  if (language === "en") return "en-IN";
  if (language === "hi") return "hi-IN";
  return (override && override.trim()) || "en-IN";
}

/** Maps a voice language selection to a Whisper language code (null = auto detect). */
export function whisperLanguage(language: "auto" | "en" | "hi"): string | null {
  if (language === "en") return "en";
  if (language === "hi") return "hi";
  return null;
}
