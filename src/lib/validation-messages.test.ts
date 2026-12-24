import { describe, expect, it } from "vitest";
import { friendlyIssueMessage, friendlyValidationMessage } from "./validation-messages";

describe("friendlyValidationMessage", () => {
  it("rewrites default Zod length messages and adds the field label", () => {
    expect(
      friendlyValidationMessage({
        issues: [
          {
            code: "too_big",
            origin: "string",
            maximum: 60,
            path: ["name"],
            message: "Too big: expected string to have <=60 characters",
          },
        ],
      }),
    ).toBe("Name: Keep it under 60 characters.");
  });

  it("rewrites numeric range messages by origin", () => {
    expect(
      friendlyValidationMessage({
        issues: [
          {
            code: "too_big",
            origin: "number",
            maximum: 100,
            path: ["amountPaise"],
            message: "Too big: expected int to be <=9007199254740991",
          },
        ],
      }),
    ).toBe("Amount: That number is too large.");
    expect(
      friendlyValidationMessage({
        issues: [
          {
            code: "too_small",
            origin: "number",
            minimum: 1,
            path: ["limitPaise"],
            message: "Too small: expected int to be >=1",
          },
        ],
      }),
    ).toBe("Limit: That number is too small.");
  });

  it("rewrites invalid type and format messages", () => {
    expect(
      friendlyValidationMessage({
        issues: [
          {
            code: "invalid_type",
            path: ["title"],
            message: "Invalid input: expected string, received number",
          },
        ],
      }),
    ).toBe("Title: That doesn't look right.");
    expect(
      friendlyValidationMessage(
        {
          issues: [
            {
              code: "invalid_format",
              path: ["custom"],
              message: "Invalid string: must match pattern",
            },
          ],
        },
        { labels: { custom: "Custom areas" } },
      ),
    ).toBe("Custom areas: That doesn't look right.");
  });

  it("keeps existing custom messages untouched", () => {
    expect(
      friendlyValidationMessage({
        issues: [
          {
            code: "too_big",
            origin: "string",
            maximum: 60,
            path: ["name"],
            message: "Keep it under 60 characters",
          },
        ],
      }),
    ).toBe("Keep it under 60 characters");
    expect(
      friendlyValidationMessage({
        issues: [
          { code: "custom", path: ["amountPaise"], message: "Amount must be more than zero" },
        ],
      }),
    ).toBe("Amount must be more than zero");
  });

  it("uses the fallback when there are no issues", () => {
    expect(friendlyValidationMessage({ issues: [] }, { fallback: "Check the rows." })).toBe(
      "Check the rows.",
    );
  });

  it("works on a single issue", () => {
    expect(
      friendlyIssueMessage({
        code: "too_small",
        origin: "number",
        minimum: 1,
        message: "Too small: expected number to be >=1",
      }),
    ).toBe("That number is too small.");
  });
});
