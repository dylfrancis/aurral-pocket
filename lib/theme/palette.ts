import {
  adjustForContrast,
  clamp,
  colorAtContrast,
  contrastRatio,
  hexToOklch,
  isDarkColor,
  oklchToHex,
  overlay,
  withAlpha,
  type HexColor,
} from "@/lib/color";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";
import type { Theme, ThemeMode, ThemeSeed } from "@/lib/types/theme";

// The web's numbers, from `createThemePalette` and `tintSeedWithArtwork` in
// its `theme.ts`, so a theme's colors match between the two.

const STATUS_DEFAULTS = {
  light: { danger: "#dc2626", warning: "#b45309" },
  dark: { danger: "#ef4444", warning: "#f59e0b" },
} as const satisfies Record<ThemeMode, object>;

/** Body text's contrast, and the accent's where it draws text. */
const TEXT_CONTRAST = 4.5;

/** The accent's contrast on the background, as an icon or a fill. */
const ACCENT_CONTRAST = 3;

/** Keeps a switch's white thumb visible on a near-white accent. */
const SWITCH_THUMB = "#ffffff";
const SWITCH_CONTRAST = 1.6;

const BRAND_MUTED_ALPHA = 0.16;

function readableOn(background: HexColor, candidates: HexColor[]): HexColor {
  // Where white doesn't hold it, black always does.
  return (
    [...candidates, "#ffffff" as const].find(
      (color) => contrastRatio(color, background) >= TEXT_CONTRAST,
    ) ?? "#000000"
  );
}

/** The app's colors, worked out from a theme's few. */
function createPalette(seed: ThemeSeed) {
  const { background } = seed;
  const dark = isDarkColor(background);
  const base = hexToOklch(background);
  const ladder = dark ? Math.max(base.l, 0.11) : base.l;
  const shade = (delta: number) => oklchToHex({ ...base, l: ladder + delta });
  const raised = shade(dark ? 0.055 : -0.035);
  // Sheets sit on this one, so text is measured against it rather than the
  // web's popover surface, which is darker in a dark theme.
  const mid = shade(dark ? 0.11 : -0.075);

  const text = adjustForContrast(
    seed.text ??
      oklchToHex({
        l: dark ? 0.96 : 0.2,
        c: Math.min(base.c, 0.02),
        h: base.h,
      }),
    mid,
    7,
  );
  const textColor = hexToOklch(text);
  const textContrast = contrastRatio(text, mid);
  const mutedContrast = clamp(textContrast * 0.48, 4.6, textContrast);
  const subtleContrast = clamp(textContrast * 0.25, 3.2, mutedContrast);
  const muted = colorAtContrast(textColor, mid, mutedContrast, dark);
  const subtle = colorAtContrast(textColor, mid, subtleContrast, dark);

  const accent = drawnAccent(seed);
  const accentContrast = readableOn(accent, [text, background]);
  const defaults = STATUS_DEFAULTS[dark ? "dark" : "light"];
  const status = (role: keyof typeof defaults) =>
    adjustForContrast(seed[role] ?? defaults[role], mid, TEXT_CONTRAST);

  return {
    text,
    background,
    surfaceElevated: raised,
    card: raised,
    surfaceMid: mid,
    brand: accent,
    icon: muted,
    tabIconDefault: muted,
    tabIconSelected: accent,
    error: status("danger"),
    warning: status("warning"),
    subtle: muted,
    tertiary: subtle,
    separator: mid,
    inputBackground: mid,
    inputText: text,
    placeholder: subtle,
    // Text in the accent, which the accent itself is too faint for. Measured
    // on `brandMuted`, where some of it sits.
    brandStrong: adjustForContrast(
      accent,
      overlay(accent, BRAND_MUTED_ALPHA, mid),
      TEXT_CONTRAST,
    ),
    brandMuted: withAlpha(accent, BRAND_MUTED_ALPHA),
    tagFill: withAlpha(text, 0.1),
    tagFillPressed: withAlpha(text, 0.16),
    buttonPrimary: accent,
    buttonPrimaryText: accentContrast,
    switchOn: adjustForContrast(
      seed.control ?? accent,
      SWITCH_THUMB,
      SWITCH_CONTRAST,
    ),
    switchThumb: SWITCH_THUMB,
  };
}

export type Palette = ReturnType<typeof createPalette>;

/** The other version of a theme that has only one. */
function mirrorSeed(seed: ThemeSeed, mode: ThemeMode): ThemeSeed {
  const dark = mode === "dark";
  const background = hexToOklch(seed.background);
  const text = seed.text ? hexToOklch(seed.text) : null;
  return {
    ...seed,
    background: oklchToHex(
      dark
        ? { l: 0.2, c: Math.min(background.c, 0.03), h: background.h }
        : { l: 0.98, c: Math.min(background.c * 0.5, 0.012), h: background.h },
    ),
    ...(text && {
      text: oklchToHex({
        l: dark ? 0.93 : 0.24,
        c: Math.min(text.c, 0.03),
        h: text.h,
      }),
    }),
  };
}

function themeSeed(theme: Theme, mode: ThemeMode): ThemeSeed {
  const direct = theme[mode];
  if (direct) return direct;
  const other = theme[mode === "dark" ? "light" : "dark"];
  return other ? mirrorSeed(other, mode) : BUILT_IN_THEMES[0][mode];
}

/** An accent as it's drawn, which can be lighter or darker than it was picked. */
function drawnAccent({ accent, background }: ThemeSeed): HexColor {
  return adjustForContrast(accent, background, ACCENT_CONTRAST);
}

/**
 * The two colors that tell a theme apart, without working out the rest: its
 * background, and its own or a picked accent.
 */
export function themePreview(
  theme: Theme,
  mode: ThemeMode,
  picked?: HexColor | null,
): { background: HexColor; accent: HexColor } {
  const seed = themeSeed(theme, mode);
  return {
    background: seed.background,
    accent: drawnAccent(picked ? { ...seed, accent: picked } : seed),
  };
}

/** The theme's background, taking a faint tint of the artwork's hue. */
function tintBackground(background: HexColor, artwork: HexColor): HexColor {
  const art = hexToOklch(artwork);
  return oklchToHex({
    l: hexToOklch(background).l,
    c: isDarkColor(background)
      ? Math.min(0.022, art.c * 0.25)
      : Math.min(0.014, art.c * 0.15),
    h: art.h,
  });
}

type PaletteOverrides = {
  /** A picked accent. */
  accent?: HexColor | null;
  /** The playing song's color, which wins over a picked accent. */
  artwork?: HexColor | null;
};

export function themePalette(
  theme: Theme,
  mode: ThemeMode,
  { accent, artwork }: PaletteOverrides = {},
): Palette {
  const seed = themeSeed(theme, mode);
  const override = artwork ?? accent;
  if (!override) return createPalette(seed);
  return createPalette({
    ...seed,
    accent: override,
    control: undefined,
    background: artwork
      ? tintBackground(seed.background, artwork)
      : seed.background,
  });
}
