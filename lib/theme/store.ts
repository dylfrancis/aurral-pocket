import { createContext, use, useSyncExternalStore } from "react";
import { Appearance, AppState } from "react-native";
import { activeAccountId } from "@/lib/account-scope";
import type { HexColor } from "@/lib/color";
import { createListeners } from "@/lib/listeners";
import { NO_COVER_COLORS, type CoverColors } from "@/lib/player/artwork-tint";
import { createSerialQueue } from "@/lib/serial-queue";
import { settingsChanged } from "@/lib/settings-sync";
import { AppStorage } from "@/lib/storage";
import { DEFAULT_THEME_SETTINGS, findTheme } from "@/lib/theme/document";
import { fadeColors } from "@/lib/theme/fade";
import { themePalette, type Palette } from "@/lib/theme/palette";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";
import type { Theme, ThemeMode, ThemeSettings } from "@/lib/types/theme";

/** What the palette comes from. Replaced only when one of them changes. */
export type Look = {
  theme: Theme;
  accent: HexColor | null;
  artwork: HexColor | null;
};

/**
 * How long a new song has the app to itself before its colors follow. Songs
 * skipped through within it never show theirs.
 */
const SONG_SETTLES_MS = 500;

let settings = DEFAULT_THEME_SETTINGS;
let playingCover = NO_COVER_COLORS;
let look = currentLook();
/** The color behind the playing song's cover, changed along with the look. */
let glow: HexColor | null = null;
let songSettling: ReturnType<typeof setTimeout> | undefined;
const listeners = createListeners();
const inOrder = createSerialQueue();
let lastWrite: Promise<void> = Promise.resolve();

function currentLook(): Look {
  const { document, accent } = settings;
  return {
    theme: selectedTheme(settings),
    accent,
    artwork: document.matchArtwork ? playingCover.accent : null,
  };
}

function isLookStale(): boolean {
  const next = currentLook();
  return (
    next.theme !== look.theme ||
    next.accent !== look.accent ||
    next.artwork !== look.artwork
  );
}

function redraw(): void {
  if (isLookStale()) look = currentLook();
  glow = playingCover.color;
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
  redraw();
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
  const turnsLightOrDark = next.document.appearance !== appearance;
  if (turnsLightOrDark || isLookStale()) {
    void fadeColors(
      () => {
        if (turnsLightOrDark) applyAppearance(settings);
        redraw();
      },
      { turnsLightOrDark },
    );
  }
  // The colors can wait a moment for the fade. Settings' rows don't.
  listeners.emit();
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

/** The playing song's colors, or none while no song is loaded. */
export function setPlayingCover(colors: CoverColors): void {
  clearTimeout(songSettling);
  playingCover = colors;
  // With Immersive mode off only the player changes, and eases its glow in
  // itself. In the background there's nothing to hold up, and Android stops
  // timers there.
  if (!settings.document.matchArtwork || AppState.currentState !== "active") {
    if (isBehindSong()) redraw();
    return;
  }
  // The whole app redraws, which would hold up the new song's title and cover.
  songSettling = setTimeout(() => {
    if (isBehindSong()) void fadeColors(redraw);
  }, SONG_SETTLES_MS);
}

function isBehindSong(): boolean {
  return isLookStale() || glow !== playingCover.color;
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

/** The look the app has now, whatever the page this is read from still has. */
export function useLook(): Look {
  return useSyncExternalStore(listeners.add, getLook);
}

/**
 * A tab's and a page's own look, which can be behind the app's. Two contexts,
 * as React redraws whatever reads one that changed further up, even from a
 * nearer provider that didn't: one would redraw the pages under the top one.
 */
export const TabLook = createContext<Look | null>(null);
export const PageLook = createContext<Look | null>(null);

const neverChanges = () => () => {};
const getNoLook = () => null;

export function usePalette(mode: ThemeMode): Palette {
  const own = use(PageLook) ?? use(TabLook);
  // React can't pause what a store redraws, so what's in a tab or a page
  // doesn't listen to this one.
  const app = useSyncExternalStore(
    own ? neverChanges : listeners.add,
    own ? getNoLook : getLook,
  );
  return paletteOf(own ?? app ?? look, mode);
}

const getGlow = () => glow;

/** Null for no song, or one whose cover can't be read. */
export function usePlayingGlow(): HexColor | null {
  return useSyncExternalStore(listeners.add, getGlow);
}

export function useThemeSettings(): ThemeSettings {
  return useSyncExternalStore(listeners.add, getThemeSettings);
}
