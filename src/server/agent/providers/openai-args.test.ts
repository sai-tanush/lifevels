import { describe, expect, it } from "vitest";
import { parseOpenAIResponse, parseToolArguments, repairToolArgumentsText } from "./openai";

describe("parseToolArguments tolerant repair", () => {
  it("parses valid JSON strings and passes objects through", () => {
    expect(parseToolArguments('{"amount":450,"category":"Food"}')).toEqual({
      amount: 450,
      category: "Food",
    });
    expect(parseToolArguments({ amount: 450 })).toEqual({ amount: 450 });
  });

  it("repairs fenced JSON, surrounding prose and trailing commas", () => {
    expect(parseToolArguments('```json\n{"amount": 450, "category": "Food",}\n```')).toEqual({
      amount: 450,
      category: "Food",
    });
    expect(parseToolArguments('Sure! {"amount": 450, "note": "lunch",}')).toEqual({
      amount: 450,
      note: "lunch",
    });
  });

  it("repairs unquoted keys and single-quoted strings", () => {
    expect(parseToolArguments("{amount: 450, category: 'Food'}")).toEqual({
      amount: 450,
      category: "Food",
    });
    expect(parseToolArguments("{'amount': '450', 'category': 'Food'}")).toEqual({
      amount: "450",
      category: "Food",
    });
    expect(repairToolArgumentsText("{\n  // note\n  amount: 10,\n}")).toContain('"amount": 10');
  });

  it("returns an empty object for unrepairable text", () => {
    expect(parseToolArguments("not json at all")).toEqual({});
    expect(parseToolArguments("")).toEqual({});
    expect(parseToolArguments(null)).toEqual({});
  });

  it("is used by the OpenAI response parser", () => {
    const response = parseOpenAIResponse({
      choices: [
        {
          message: {
            content: "",
            tool_calls: [
              {
                id: "call_1",
                type: "function",
                function: {
                  name: "add_expense",
                  arguments: "{amount: '450', category: 'Food',}",
                },
              },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });
    expect(response.toolCalls[0]).toMatchObject({
      id: "call_1",
      name: "add_expense",
      args: { amount: "450", category: "Food" },
    });
  });
});
