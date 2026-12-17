import { themePalette, type Palette } from "@/lib/theme/palette";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";
import { setAccent } from "@/lib/theme/store";
import type { ThemeMode } from "@/lib/types/theme";

const LIME = "#84cc16";

/**
 * Picks an accent and returns the colors it gives. The default theme's own is
 * the color of its text, so a test couldn't tell the two apart.
 */
export function pickLimeAccent(mode: ThemeMode): Palette {
  setAccent(LIME);
  return themePalette(BUILT_IN_THEMES[0], mode, { accent: LIME });
}
