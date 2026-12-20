export const AREA_COLOR_NAMES = [
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
] as const;

export type AreaColor = (typeof AREA_COLOR_NAMES)[number];

export const AREA_COLORS: Record<AreaColor, { label: string; cssVar: string }> = {
  gray: { label: "Gray", cssVar: "var(--area-gray)" },
  brown: { label: "Brown", cssVar: "var(--area-brown)" },
  orange: { label: "Orange", cssVar: "var(--area-orange)" },
  yellow: { label: "Yellow", cssVar: "var(--area-yellow)" },
  green: { label: "Green", cssVar: "var(--area-green)" },
  blue: { label: "Blue", cssVar: "var(--area-blue)" },
  purple: { label: "Purple", cssVar: "var(--area-purple)" },
  pink: { label: "Pink", cssVar: "var(--area-pink)" },
  red: { label: "Red", cssVar: "var(--area-red)" },
};

export function areaColorVar(color: string | null | undefined): string {
  if (color && color in AREA_COLORS) {
    return AREA_COLORS[color as AreaColor].cssVar;
  }
  return AREA_COLORS.gray.cssVar;
}
