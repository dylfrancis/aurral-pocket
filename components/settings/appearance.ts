import type { HexColor } from "@/lib/color";
import type { ThemeAppearance } from "@/lib/types/theme";

export const APPEARANCE_OPTIONS: ThemeAppearance[] = [
  "system",
  "light",
  "dark",
];

export const APPEARANCE_LABELS: Record<ThemeAppearance, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

type AccentColor = { label: string; color: HexColor };

/** Colors to pick over a theme's own accent. Lime was Pocket's, before themes. */
export const ACCENT_COLORS: readonly AccentColor[] = [
  { label: "Lime", color: "#84cc16" },
  { label: "Green", color: "#22c55e" },
  { label: "Teal", color: "#14b8a6" },
  { label: "Blue", color: "#3b82f6" },
  { label: "Purple", color: "#a855f7" },
  { label: "Pink", color: "#ec4899" },
  { label: "Red", color: "#ef4444" },
  { label: "Orange", color: "#f97316" },
  { label: "Yellow", color: "#eab308" },
];

export const THEME_ACCENT_LABEL = "Theme Default";
export const CUSTOM_ACCENT_LABEL = "Custom";

export function accentLabel(accent: HexColor | null): string {
  if (!accent) return THEME_ACCENT_LABEL;
  return (
    ACCENT_COLORS.find(({ color }) => color === accent)?.label ??
    CUSTOM_ACCENT_LABEL
  );
}
