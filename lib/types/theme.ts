import type { HexColor } from "@/lib/color";

export const THEME_APPEARANCES = ["system", "light", "dark"] as const;
export type ThemeAppearance = (typeof THEME_APPEARANCES)[number];
export type ThemeMode = "light" | "dark";

/** The few colors a theme is made from. `lib/theme/palette.ts` derives the rest. */
export type ThemeSeed = {
  background: HexColor;
  accent: HexColor;
  text?: HexColor;
  danger?: HexColor;
  warning?: HexColor;
  success?: HexColor;
  info?: HexColor;
  /** Switches, where they aren't the accent. Only the Aurral theme has one. */
  control?: HexColor;
};

export type Theme = { id: string; name: string } & (
  | { light: ThemeSeed; dark?: ThemeSeed }
  | { light?: ThemeSeed; dark: ThemeSeed }
);

/** An account's theme on Aurral, which the web writes too. */
export type ThemeDocument = {
  version: 2;
  themeId: string;
  appearance: ThemeAppearance;
  /** Immersive mode. */
  matchArtwork: boolean;
  /** Custom themes made on the web. */
  themes: Theme[];
};

/** The parts of an account's theme that Pocket changes. */
export type ThemeChoices = Pick<
  ThemeDocument,
  "themeId" | "appearance" | "matchArtwork"
>;

/** How the app looks for one account, kept on the phone. */
export type ThemeSettings = {
  document: ThemeDocument;
  /**
   * A color picked over the theme's own accent. Aurral's document has no field
   * for it, so it never leaves the phone.
   */
  accent: HexColor | null;
  /** Follow the theme saved on Aurral, and save changes to it. */
  syncs: boolean;
  /** Choices made here that haven't reached Aurral. */
  unsent: Partial<ThemeChoices>;
};
