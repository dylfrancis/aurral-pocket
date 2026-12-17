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
  light: { danger: "#dc2626", warning: "#b45309", info: "#2563eb" },
  dark: { danger: "#ef4444", warning: "#f59e0b", info: "#60a5fa" },
} as const satisfies Record<ThemeMode, object>;

/** Body text's contrast, and the accent's where it draws text. */
const TEXT_CONTRAST = 4.5;

/** Keeps a switch's white thumb visible on a near-white accent. */
const SWITCH_THUMB = "#ffffff";
const SWITCH_CONTRAST = 1.6;

const BRAND_MUTED_ALPHA = 0.16;

function readableOn(background: HexColor, candidates: HexColor[]): HexColor {
  const contrast = (color: HexColor) => contrastRatio(color, background);
  return (
    [...candidates, "#ffffff" as const, "#000000" as const].find(
      (color) => contrast(color) >= TEXT_CONTRAST,
    ) ?? (contrast("#ffffff") >= contrast("#000000") ? "#ffffff" : "#000000")
  );
}

/** The app's colors, worked out from a theme's few. */
export function createPalette(seed: ThemeSeed) {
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

  const accent = adjustForContrast(seed.accent, background, 3);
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
    tint: accent,
    icon: muted,
    tabIconDefault: muted,
    tabIconSelected: accent,
    error: status("danger"),
    warning: status("warning"),
    subtle: muted,
    tertiary: subtle,
    separator: mid,
    inputBackground: mid,
    inputBorder: "transparent",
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
    complete: status("info"),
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

export function themeSeed(theme: Theme, mode: ThemeMode): ThemeSeed {
  const direct = theme[mode];
  if (direct) return direct;
  const other = theme[mode === "dark" ? "light" : "dark"];
  return other ? mirrorSeed(other, mode) : BUILT_IN_THEMES[0][mode];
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
