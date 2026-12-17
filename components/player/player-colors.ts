import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import { adjustForContrast } from "@/lib/color";
import { STRONGEST_TINT } from "@/lib/player/artwork-tint";
import type { Palette } from "@/lib/theme/palette";
import type { ThemeMode } from "@/lib/types/theme";

/**
 * What the full player and the cover tints draw on top of artwork colors. The
 * same for every theme: the tints stop where these still read, and a theme's
 * own softer text wouldn't.
 */
export const PLAYER_FOREGROUND = {
  dark: {
    text: "#ffffff",
    // Brighter than a theme's gray, which drops below 4.5:1 on the tint.
    subtle: "rgba(255, 255, 255, 0.7)",
    // Brighter than a theme's amber, which drops below 4.5:1 on the tint.
    warning: "#fbbf24",
    faint: "rgba(255, 255, 255, 0.35)",
    separator: "rgba(255, 255, 255, 0.15)",
    pressedFill: "rgba(255, 255, 255, 0.15)",
    selectedFill: "rgba(255, 255, 255, 0.9)",
    // White on it holds 4.5:1, which a dark theme's lighter red doesn't.
    destructive: "#dc2626",
    destructiveText: "#ffffff",
  },
  light: {
    text: "#111111",
    // Darker than a theme's gray, which drops below 4.5:1 on the tint.
    subtle: "#565656",
    // Darker than a theme's amber, which drops below 4.5:1 on the tint.
    warning: "#774a03",
    faint: "rgba(0, 0, 0, 0.25)",
    separator: "rgba(0, 0, 0, 0.1)",
    pressedFill: "rgba(0, 0, 0, 0.08)",
    selectedFill: "rgba(0, 0, 0, 0.85)",
    destructive: "#dc2626",
    destructiveText: "#ffffff",
  },
} as const;

/** An icon's contrast against what's behind it. */
const ICON_CONTRAST = 3;

/**
 * Lifts artwork off the tint behind it. A box shadow isn't cut by the view's
 * own clip, so one view can both round the art and shade it.
 */
export const ARTWORK_SHADOW = "0px 10px 18px rgba(0, 0, 0, 0.3)";

function playerColors({ background, brand }: Palette, scheme: ThemeMode) {
  return {
    ...PLAYER_FOREGROUND[scheme],
    /** What the tint fades into. */
    background,
    // Immersive mode takes the accent from the same cover as the tint, so it
    // can need a lighter or darker shade to show on it.
    brand: adjustForContrast(brand, STRONGEST_TINT[scheme], ICON_CONTRAST),
  };
}

// Every row of the queue asks for these, and the accent's shade takes a search.
// A palette is for one scheme, and is replaced when a color changes.
const byPalette = new WeakMap<Palette, ReturnType<typeof playerColors>>();

export function usePlayerColors() {
  const scheme = useColorScheme();
  const palette = useColors();
  const colors = byPalette.get(palette) ?? playerColors(palette, scheme);
  byPalette.set(palette, colors);
  return colors;
}
