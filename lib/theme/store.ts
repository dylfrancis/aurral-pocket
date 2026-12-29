import { useSyncExternalStore } from "react";
import { Appearance, AppState } from "react-native";
import { activeAccountId } from "@/lib/account-scope";
import type { HexColor } from "@/lib/color";
import { createListeners } from "@/lib/listeners";
import { NO_COVER_COLORS, type CoverColors } from "@/lib/player/artwork-tint";
import { createSerialQueue } from "@/lib/serial-queue";
import { settingsChanged } from "@/lib/settings-sync";
import { AppStorage } from "@/lib/storage";
import {
  DEFAULT_THEME_SETTINGS,
  findTheme,
  forAnotherAccount,
} from "@/lib/theme/document";
import { fadeColors } from "@/lib/theme/fade";
import { BUILT_IN_THEMES } from "@/lib/theme/presets";
import type { Theme, ThemeSettings } from "@/lib/types/theme";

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
  const [own, last] = await Promise.all([
    AppStorage.getAccountTheme(account),
    AppStorage.getLastTheme(),
  ]);
  const opened =
    own ?? (last ? forAnotherAccount(last) : DEFAULT_THEME_SETTINGS);
  if (activeAccountId() !== account) return;
  settings = opened;
  applyAppearance(opened);
  redraw();
  const lastUnchanged =
    last !== null && JSON.stringify(opened) === JSON.stringify(last);
  await Promise.all([
    lastUnchanged ? undefined : AppStorage.setLastTheme(opened),
    own ? undefined : AppStorage.setAccountTheme(opened, account),
  ]);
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

export function getLook(): Look {
  return look;
}

/** Hear the look, the glow or the settings change. Returns unsubscribe. */
export function onThemeChanged(listener: () => void): () => void {
  return listeners.add(listener);
}

/** The look the app has now, whatever the page this is read from still has. */
export function useLook(): Look {
  return useSyncExternalStore(listeners.add, getLook);
}

const getGlow = () => glow;

/** Null for no song, or one whose cover can't be read. */
export function usePlayingGlow(): HexColor | null {
  return useSyncExternalStore(listeners.add, getGlow);
}

export function useThemeSettings(): ThemeSettings {
  return useSyncExternalStore(listeners.add, getThemeSettings);
}
