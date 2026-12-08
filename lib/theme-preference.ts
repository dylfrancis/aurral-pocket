import { activeAccountId } from "@/lib/account-scope";
import { settingsChanged } from "@/lib/settings-sync";
import { AppStorage } from "@/lib/storage";
import type { ThemePreference } from "@/lib/types/theme";

const listeners = new Set<(preference: ThemePreference) => void>();

/** Hear the theme of each account as it opens. Returns unsubscribe. */
export function onAccountTheme(
  listener: (preference: ThemePreference) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Applies the active account's theme. One without its own keeps the theme the
 * phone last showed.
 */
export async function openAccountTheme(): Promise<void> {
  const account = activeAccountId();
  const own = await AppStorage.getAccountTheme(account);
  const preference = own ?? (await AppStorage.getThemePreference()) ?? "system";
  if (own) await AppStorage.setThemePreference(preference);
  else await AppStorage.setAccountTheme(preference, account);
  listeners.forEach((listener) => listener(preference));
}

export async function saveThemePreference(
  preference: ThemePreference,
): Promise<void> {
  const account = activeAccountId();
  await Promise.all([
    AppStorage.setThemePreference(preference),
    AppStorage.setAccountTheme(preference, account),
  ]);
  settingsChanged(account);
}
