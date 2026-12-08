import {
  openAccountPlayback,
  playbackSettingsWritten,
} from "@/lib/player/playback-settings";
import { settingsCopied } from "@/lib/settings-sync";
import { openAccountTheme } from "@/lib/theme-preference";

/** Applies the active account's appearance and playback choices. */
export async function openAccountSettings(): Promise<void> {
  // A change made just before a switch can still be on its way here.
  await playbackSettingsWritten();
  await settingsCopied();
  await Promise.all([openAccountTheme(), openAccountPlayback()]);
}
