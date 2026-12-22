export type ResolvedTheme = "light" | "dark" | undefined;

export function nextTheme(resolved: ResolvedTheme): "light" | "dark" {
  return resolved === "dark" ? "light" : "dark";
}

export function themeToggleLabel(resolved: ResolvedTheme): string {
  return resolved === "dark" ? "Switch to light mode" : "Switch to dark mode";
}
