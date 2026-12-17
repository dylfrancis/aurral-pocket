import {
  openAccountPlayback,
  playbackSettingsWritten,
} from "@/lib/player/playback-settings";
import { settingsCopied } from "@/lib/settings-sync";
import { openAccountTheme, themeSettingsWritten } from "@/lib/theme/store";

/** Applies the active account's appearance and playback choices. */
export async function openAccountSettings(): Promise<void> {
  // A change made just before a switch can still be on its way here.
  await Promise.all([playbackSettingsWritten(), themeSettingsWritten()]);
  await settingsCopied();
  await Promise.all([openAccountTheme(), openAccountPlayback()]);
}
