import { describe, expect, it } from "vitest";
import {
  browserSpeechLanguage,
  captureInsertContext,
  insertTranscriptAtContext,
  normalizeTranscript,
  whisperLanguage,
} from "./text";

describe("transcript insertion", () => {
  it("appends with a space to existing text", () => {
    const value = "Note:";
    const context = captureInsertContext(value, value.length, value.length);
    expect(insertTranscriptAtContext(context, " add a task ")).toBe("Note: add a task");
  });

  it("keeps text after the cursor and spaces both sides", () => {
    const value = "beforeafter";
    const context = captureInsertContext(value, 6, 6);
    expect(insertTranscriptAtContext(context, "middle")).toBe("before middle after");
  });

  it("replaces a selection", () => {
    const value = "one two";
    const context = captureInsertContext(value, 4, 7);
    expect(insertTranscriptAtContext(context, "three")).toBe("one three");
  });

  it("does not add a space before punctuation", () => {
    const value = "hello world";
    const context = captureInsertContext(value, 5, 5);
    expect(insertTranscriptAtContext(context, "big")).toBe("hello big world");
    expect(insertTranscriptAtContext({ before: "hello", after: "." }, "world")).toBe(
      "hello world.",
    );
  });

  it("collapses whitespace and handles empty transcripts", () => {
    expect(normalizeTranscript("  hello \n  there  ")).toBe("hello there");
    const context = { before: "abc", after: "def" };
    expect(insertTranscriptAtContext(context, "   ")).toBe("abcdef");
    expect(insertTranscriptAtContext(null, " solo ")).toBe("solo");
  });

  it("clamps cursor positions and handles missing selection", () => {
    expect(captureInsertContext("abc", -5, 99)).toEqual({ before: "", after: "" });
    expect(captureInsertContext("abc", null, null)).toEqual({ before: "abc", after: "" });
    expect(captureInsertContext("abc", 2, 1)).toEqual({ before: "a", after: "c" });
  });
});

describe("language mapping", () => {
  it("maps browser and whisper language choices", () => {
    expect(browserSpeechLanguage("auto", "en-GB")).toBe("en-GB");
    expect(browserSpeechLanguage("auto", "")).toBe("en-IN");
    expect(browserSpeechLanguage("en", "en-GB")).toBe("en-IN");
    expect(browserSpeechLanguage("hi", undefined)).toBe("hi-IN");
    expect(whisperLanguage("auto")).toBeNull();
    expect(whisperLanguage("en")).toBe("en");
    expect(whisperLanguage("hi")).toBe("hi");
  });
});
