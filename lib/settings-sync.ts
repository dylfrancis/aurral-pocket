import AsyncStorage from "@react-native-async-storage/async-storage";
import { activeAccountId, userKey } from "@/lib/account-scope";
import {
  getAccounts,
  isSyncingSettings,
  setSyncsSettings,
  type SavedAccount,
} from "@/lib/accounts";
import { createListeners } from "@/lib/listeners";
import { AppStorage } from "@/lib/storage";
import { choicesOf, forAnotherAccount } from "@/lib/theme/document";

/**
 * Copies one account's settings to the others on the phone: once, when asked,
 * or after every change with Sync Settings on. Each account keeps its own
 * copy, so turning sync off leaves them all as they are.
 *
 * Aurral keeps the theme itself, so another account only owes it to its
 * server, and sends it when it's next open.
 */
export const LAYOUT_KEYS = {
  tabBar: "tabBar",
  search: "searchLayout",
  artistPage: "artistPageLayout",
} as const;

let copying: Promise<void> = Promise.resolve();
const listeners = createListeners<[layoutKeys: string[]]>();
const syncStartListeners = createListeners<[from: string]>();

/**
 * Hear Sync Settings turned on, before the accounts change: for what's shared
 * rather than copied. Returns unsubscribe.
 */
export function onSettingsSyncStarted(
  listener: (from: string) => void,
): () => void {
  return syncStartListeners.add(listener);
}

/**
 * Hear which stored layouts a copy replaced, to read them again. Returns
 * unsubscribe.
 */
export function onLayoutsCopied(
  listener: (layoutKeys: string[]) => void,
): () => void {
  return listeners.add(listener);
}

export function settingsCopied(): Promise<void> {
  return copying;
}

export function copySettings({ from = activeAccountId() } = {}): Promise<void> {
  const accounts = getAccounts();
  const source = accounts.find((account) => account.id === from);
  const targets = accounts.filter((account) => account.id !== from);
  if (source && targets.length > 0) {
    copying = copying
      .then(async () => {
        await copyChoices(source, targets);
        await copyLayouts(source, targets);
      })
      .catch(() => {});
  }
  return copying;
}

/** Call once a changed setting is stored. Does nothing with sync off. */
export function settingsChanged(from: string): void {
  if (isSyncingSettings()) void copySettings({ from });
}

/** Turning it on gives the other accounts this one's settings. */
export function setSettingsSync(on: boolean): void {
  if (on) syncStartListeners.emit(activeAccountId());
  setSyncsSettings(on);
  if (on) void copySettings();
}

/** With sync on, gives an account its layouts before its first screen. */
export async function copyLayoutsToNewAccount(
  account: SavedAccount,
): Promise<void> {
  const source = getAccounts().find(
    (other) => other.id !== account.id && other.userId !== null && !other.isNew,
  );
  if (isSyncingSettings() && source) {
    await copyLayouts(source, [account]);
  }
}

async function copyChoices(
  source: SavedAccount,
  targets: SavedAccount[],
): Promise<void> {
  const [theme, playback] = await Promise.all([
    AppStorage.getAccountTheme(source.id),
    AppStorage.getAccountPlayback(source.id),
  ]);
  const owedTheme = theme && {
    ...forAnotherAccount(theme),
    unsent: theme.syncs ? choicesOf(theme.document) : {},
  };
  await Promise.all(
    targets.flatMap(({ id }) => [
      owedTheme ? AppStorage.setAccountTheme(owedTheme, id) : undefined,
      playback ? AppStorage.setAccountPlayback(playback, id) : undefined,
    ]),
  );
}

async function copyLayouts(
  source: SavedAccount,
  targets: SavedAccount[],
): Promise<void> {
  if (source.userId === null) return;
  const replaced: string[] = [];
  for (const name of Object.values(LAYOUT_KEYS)) {
    const layout = await AsyncStorage.getItem(
      userKey(name, source.userId, source.serverId),
    );
    for (const target of targets) {
      if (target.userId === null) continue;
      const key = userKey(name, target.userId, target.serverId);
      if (layout) await AsyncStorage.setItem(key, layout);
      else await AsyncStorage.removeItem(key);
      replaced.push(key);
    }
  }
  listeners.emit(replaced);
}
