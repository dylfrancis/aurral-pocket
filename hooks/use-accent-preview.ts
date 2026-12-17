import { useColorScheme } from "@/hooks/use-color-scheme";
import type { HexColor } from "@/lib/color";
import { themePreview } from "@/lib/theme/palette";
import { selectedTheme, useThemeSettings } from "@/lib/theme/store";

/**
 * Shows an accent as the theme draws it, which can be lighter or darker than it
 * was picked. Null is the theme's own.
 */
export function useAccentPreview(): (accent: HexColor | null) => HexColor {
  const scheme = useColorScheme();
  const theme = selectedTheme(useThemeSettings());
  return (accent) => themePreview(theme, scheme, accent).accent;
}
