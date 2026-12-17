import type { ImageColorsResult } from "react-native-image-colors";
import {
  hexChannels,
  hexToLinear,
  hexToOklch,
  linearLuminance,
  linearToHex,
  oklchToLinear,
  type HexColor,
  type Triple,
} from "@/lib/color";

// Relative luminance limits that keep the player's secondary text at 4.5:1:
// white at 70% needs 8:1 for full white, and the light player's gray needs
// 0.6. The light limit also sets how far the tint stands out from the light
// background, about 1.5:1.
const MAX_DARK_TINT_LUMINANCE = 0.08;
const MIN_LIGHT_TINT_LUMINANCE = 0.6;

const gray = (luminance: number) =>
  linearToHex([luminance, luminance, luminance]);

/** The tint hardest to read on in each scheme, as a gray. */
export const STRONGEST_TINT = {
  dark: gray(MAX_DARK_TINT_LUMINANCE),
  light: gray(MIN_LIGHT_TINT_LUMINANCE),
} as const;

/** Halvings per search, far finer than an 8-bit channel. */
const SEARCH_STEPS = 20;

/** Below these, a color reads as gray or black rather than as the cover's color. */
const MIN_SATURATION = 0.25;
const MIN_VALUE = 0.2;

/**
 * Below this OKLCH chroma, and outside these lightnesses, the web doesn't count
 * a color as the cover's own, and Immersive mode leaves the theme's accent be.
 */
const MIN_CHROMA = 0.04;
const VIVID_LIGHTNESS = { min: 0.2, max: 0.95 };

export type CoverColors = {
  /** For behind the cover. */
  color: HexColor | null;
  /** For the app's accent in Immersive mode. Null for a gray cover. */
  accent: HexColor | null;
};

export const NO_COVER_COLORS: CoverColors = { color: null, accent: null };

/** The cover's colors, the most common first. */
function candidatesOf(colors: ImageColorsResult): HexColor[] {
  const candidates =
    colors.platform === "ios"
      ? [colors.background, colors.primary, colors.secondary, colors.detail]
      : [
          colors.dominant,
          colors.vibrant,
          colors.darkVibrant,
          colors.muted,
          colors.darkMuted,
        ];
  return candidates
    .map(parseHex)
    .filter((hex): hex is HexColor => hex !== null);
}

/** The color behind the cover in the player and on its pages. */
export function pickCoverColor(colors: ImageColorsResult): HexColor | null {
  // On a dark sleeve the most common color is black, so the lively accents
  // behind it are the fallback.
  const candidates = candidatesOf(colors);
  return candidates.find(isLively) ?? candidates[0] ?? null;
}

/**
 * The cover's color as the app's accent: the one behind the cover where that's
 * vivid enough, or else the first that is. Null for a gray cover.
 */
export function pickCoverAccent(colors: ImageColorsResult): HexColor | null {
  const picked = pickCoverColor(colors);
  if (picked && isVivid(picked)) return picked;
  return candidatesOf(colors).find(isVivid) ?? null;
}

/** Darkens or lightens the cover color, keeping its hue, so the scheme's text reads on it. */
export function tintForScheme(color: string, scheme: "light" | "dark"): string {
  const hex = parseHex(color);
  if (!hex) return color;
  const linear = hexToLinear(hex);
  const luminance = linearLuminance(linear);

  if (scheme === "dark") {
    if (luminance <= MAX_DARK_TINT_LUMINANCE) return hex;
    // Luminance is linear in the channels, so one factor scales it exactly.
    const factor = MAX_DARK_TINT_LUMINANCE / luminance;
    const [r, g, b] = linear;
    // Rounded away from the limit, so an 8-bit channel can't cross it again.
    return linearToHex([r * factor, g * factor, b * factor], Math.floor);
  }

  if (luminance >= MIN_LIGHT_TINT_LUMINANCE) return hex;
  return lightenTo(hex, MIN_LIGHT_TINT_LUMINANCE);
}

/**
 * Raises the color's OKLCH lightness until its luminance reaches the floor,
 * keeping the hue and as much chroma as sRGB can show there. Mixing toward
 * white instead fades every cover to nearly the same pale gray.
 */
function lightenTo(hex: HexColor, minLuminance: number): HexColor {
  const { l, c, h } = hexToOklch(hex);
  const at = (lightness: number): Triple =>
    oklchToLinear({ l: lightness, c, h });
  let low = l;
  let high = 1;
  for (let step = 0; step < SEARCH_STEPS; step++) {
    const mid = (low + high) / 2;
    if (linearLuminance(at(mid)) >= minLuminance) high = mid;
    else low = mid;
  }
  return linearToHex(at(high), Math.ceil);
}

function isVivid(hex: HexColor): boolean {
  const { l, c } = hexToOklch(hex);
  return (
    c >= MIN_CHROMA && l >= VIVID_LIGHTNESS.min && l <= VIVID_LIGHTNESS.max
  );
}

function isLively(hex: HexColor): boolean {
  const channels = hexChannels(hex);
  const max = Math.max(...channels);
  const min = Math.min(...channels);
  const value = max / 255;
  const saturation = max === 0 ? 0 : (max - min) / max;
  return value >= MIN_VALUE && saturation >= MIN_SATURATION;
}

/** #rrggbb, or #rrggbbaa with the alpha dropped. */
function parseHex(hex: string): HexColor | null {
  const match = /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(hex.trim());
  return match ? `#${match[1].toLowerCase()}` : null;
}
