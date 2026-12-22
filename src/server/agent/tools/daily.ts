import { z } from "zod";
import { addWin, deleteWin, getDailyPageData, saveDailyEntry } from "@/server/services/daily";
import { defineTool } from "../registry";

export const addJournalTool = defineTool<{ text: string }>({
  name: "add_journal",
  description: "Append text to today's journal entry without overwriting what is already there.",
  scope: "journal:write",
  risk: "write",
  input: z.object({
    text: z.string().trim().min(1, "Write something to add.").max(20000, "Keep it under 20000 characters."),
  }),
  async preview(input, context) {
    const day = await getDailyPageData(context.today);
    const existing = day.entry?.journal?.trim() ?? "";
    return {
      title: "Append to today's journal",
      lines: [
        `Date: ${context.today}`,
        existing ? "Adds a new paragraph after today's entry" : "Starts today's journal entry",
        `Text: ${input.text.length > 200 ? `${input.text.slice(0, 200)}…` : input.text}`,
      ],
      risk: "write",
    };
  },
  async run(input, context) {
    const day = await getDailyPageData(context.today);
    const existing = day.entry?.journal ?? null;
    const trimmedExisting = existing?.trim() ?? "";
    const combined = trimmedExisting ? `${trimmedExisting}\n\n${input.text}` : input.text;
    await saveDailyEntry(context.today, { journal: combined });
    return {
      result: { date: context.today, journal: combined, appended: input.text },
      undo: { date: context.today, previousJournal: existing },
    };
  },
  async undo(undoData) {
    const { date, previousJournal } = undoData as { date: string; previousJournal: string | null };
    await saveDailyEntry(date, { journal: previousJournal ?? "" });
  },
});

export const addWinTool = defineTool<{ text: string }>({
  name: "add_win",
  description: "Add a win to today's daily entry.",
  scope: "journal:write",
  risk: "write",
  input: z.object({
    text: z.string().trim().min(1, "Write the win.").max(300, "Keep the win under 300 characters."),
  }),
  async preview(input, context) {
    return {
      title: `Add win: ${input.text}`,
      lines: [`Date: ${context.today}`, `Win: ${input.text}`],
      risk: "write",
    };
  },
  async run(input, context) {
    const win = await addWin(context.today, input.text, null);
    return {
      result: { id: win.id, date: win.date, text: win.text },
      undo: { winId: win.id },
    };
  },
  async undo(undoData) {
    const { winId } = undoData as { winId: string };
    await deleteWin(winId);
  },
});
