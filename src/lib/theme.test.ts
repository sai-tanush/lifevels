import { describe, expect, it } from "vitest";
import { nextTheme, themeToggleLabel } from "./theme";

describe("theme toggle", () => {
  it("flips between light and dark, defaulting to dark", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme(undefined)).toBe("dark");
  });

  it("labels the action for the resolved theme", () => {
    expect(themeToggleLabel("light")).toBe("Switch to dark mode");
    expect(themeToggleLabel("dark")).toBe("Switch to light mode");
    expect(themeToggleLabel(undefined)).toBe("Switch to dark mode");
  });
});
