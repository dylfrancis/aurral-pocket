import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";
import { activeAccountId } from "@/lib/account-scope";
import type { HexColor } from "@/lib/color";
import { createListeners } from "@/lib/listeners";
import { createSerialQueue } from "@/lib/serial-queue";
import { settingsChanged } from "@/lib/settings-sync";
import { AppStorage } from "@/lib/storage";
import { DEFAULT_THEME_SETTINGS, findTheme } from "@/lib/theme/document";
import { themePalette, type Palette } from "@/lib/theme/palette";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";
import type { Theme, ThemeMode, ThemeSettings } from "@/lib/types/theme";

/** What the palette comes from. Replaced only when one of them changes. */
type Look = {
  theme: Theme;
  accent: HexColor | null;
  artwork: HexColor | null;
};

let settings = DEFAULT_THEME_SETTINGS;
/** The playing song's color, for Immersive mode. */
let artwork: HexColor | null = null;
let look = currentLook();
const listeners = createListeners();
const inOrder = createSerialQueue();
let lastWrite: Promise<void> = Promise.resolve();

function currentLook(): Look {
  const { document, accent } = settings;
  return {
    theme: selectedTheme(settings),
    accent,
    artwork: document.matchArtwork ? artwork : null,
  };
}

function show(): void {
  const next = currentLook();
  if (
    next.theme !== look.theme ||
    next.accent !== look.accent ||
    next.artwork !== look.artwork
  ) {
    look = next;
  }
  listeners.emit();
}

// React Native forgets this between launches, so it's set as each account
// opens. "unspecified" hands it back to the phone.
function applyAppearance({ document }: ThemeSettings): void {
  Appearance.setColorScheme(
    document.appearance === "system" ? "unspecified" : document.appearance,
  );
}

export function getThemeSettings(): ThemeSettings {
  return settings;
}

/** Settles once every change so far is stored. */
export function themeSettingsWritten(): Promise<void> {
  return lastWrite;
}

/**
 * Shows the active account's theme. One without its own starts from the theme
 * the phone last showed, which it never sends to its server on its own.
 */
export async function openAccountTheme(): Promise<void> {
  const account = activeAccountId();
  const own = await AppStorage.getAccountTheme(account);
  const opened =
    own ?? inherit(await AppStorage.getLastTheme()) ?? DEFAULT_THEME_SETTINGS;
  if (activeAccountId() !== account) return;
  settings = opened;
  applyAppearance(opened);
  show();
  await Promise.all([
    AppStorage.setLastTheme(opened),
    own ? undefined : AppStorage.setAccountTheme(opened, account),
  ]);
}

/** Another account's theme, without the rest of its custom ones. */
function inherit(last: ThemeSettings | null): ThemeSettings | null {
  if (!last) return null;
  const { document } = last;
  return {
    ...last,
    unsent: {},
    document: {
      ...document,
      themes: document.themes.filter(({ id }) => id === document.themeId),
    },
  };
}

/**
 * Shows and stores the active account's changed settings. `copies` is false
 * for a change that's nothing to the phone's other accounts.
 */
export function updateThemeSettings(
  change: Partial<ThemeSettings>,
  { copies = true } = {},
): void {
  const account = activeAccountId();
  const next = { ...settings, ...change };
  const { appearance } = settings.document;
  settings = next;
  if (next.document.appearance !== appearance) applyAppearance(next);
  show();
  lastWrite = inOrder(async () => {
    await Promise.all([
      AppStorage.setLastTheme(next),
      AppStorage.setAccountTheme(next, account),
    ]);
    if (copies) settingsChanged(account);
  }).catch(() => {});
}

export function setAccent(accent: HexColor | null): void {
  if (accent !== settings.accent) updateThemeSettings({ accent });
}

/** Null while no song is loaded, or its artwork has no color to speak of. */
export function setArtworkColor(color: HexColor | null): void {
  if (color === artwork) return;
  artwork = color;
  show();
}

export function selectedTheme({ document }: ThemeSettings): Theme {
  return findTheme(document.themeId, document.themes) ?? BUILT_IN_THEMES[0];
}

const palettes = new WeakMap<Look, Partial<Record<ThemeMode, Palette>>>();

function paletteOf(from: Look, mode: ThemeMode): Palette {
  const known = palettes.get(from) ?? {};
  palettes.set(from, known);
  return (known[mode] ??= themePalette(from.theme, mode, from));
}

const getLook = () => look;

export function usePalette(mode: ThemeMode): Palette {
  return paletteOf(useSyncExternalStore(listeners.add, getLook), mode);
}

export function useThemeSettings(): ThemeSettings {
  return useSyncExternalStore(listeners.add, getThemeSettings);
}
