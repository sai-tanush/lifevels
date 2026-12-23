import { z } from "zod";
import { defineTool } from "../registry";
import { ToolError } from "../errors";

const askUserInput = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Ask one short question.")
    .max(200, "Keep the question under 200 characters."),
  options: z
    .array(z.string().trim().min(1).max(60))
    .min(2, "Give 2 to 5 short options, or leave options out.")
    .max(5, "Give 2 to 5 short options, or leave options out.")
    .optional(),
  field: z.string().trim().max(40).optional(),
});

export type AskUserInput = z.infer<typeof askUserInput>;

export const askUserTool = defineTool<AskUserInput>({
  name: "ask_user",
  description: "Ask the user one short question when a detail is missing or ambiguous.",
  scope: "tasks:read",
  risk: "read",
  chatOnly: true,
  input: askUserInput,
  async run() {
    throw new ToolError("ask_user is handled by the chat loop.");
  },
});

const updateProposalInput = z.object({
  id: z.string().trim().min(1, "Give the proposal id to update.").max(100),
  changes: z.record(z.string(), z.unknown()),
});

export type UpdateProposalInput = z.infer<typeof updateProposalInput>;

export const updateProposalTool = defineTool<UpdateProposalInput>({
  name: "update_proposal",
  description: "Revise a still-proposed chat change (correction like make it 500 or change weight to 45 kg); changes holds only the changed fields (sets for a workout).",
  scope: "tasks:read",
  risk: "read",
  chatOnly: true,
  input: updateProposalInput,
  async run() {
    throw new ToolError("update_proposal is handled by the chat loop.");
  },
});
