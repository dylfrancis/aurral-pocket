import { themePalette } from "@/lib/theme/palette";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";

/** The default theme's palettes, which components draw in unless a test picks another. */
export const Colors = {
  light: themePalette(BUILT_IN_THEMES[0], "light"),
  dark: themePalette(BUILT_IN_THEMES[0], "dark"),
};
