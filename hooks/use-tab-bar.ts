import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/contexts/auth-context";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { activeAccountId, userKey } from "@/lib/account-scope";
import {
  LAYOUT_KEYS,
  onLayoutsCopied,
  settingsChanged,
} from "@/lib/settings-sync";
import {
  DEFAULT_TAB_BAR,
  normalizeTabBar,
  shownTabs,
  tabHomeHref,
  type LibraryRowTab,
  type TabBarEntry,
  type TabId,
} from "@/lib/tab-bar";

// Each account's bar once read, shared so a save reaches every reader and a
// later mount has it on its first render: the tab bar can't change after it.
const loaded = new Map<string, readonly TabBarEntry[]>();
const reading = new Set<string>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

onLayoutsCopied((keys) => keys.forEach((key) => loaded.delete(key)));

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function load(key: string) {
  if (loaded.has(key) || reading.has(key)) return;
  reading.add(key);
  void AsyncStorage.getItem(key)
    .then((raw) => normalizeTabBar(raw ? JSON.parse(raw) : null))
    .catch(() => normalizeTabBar(null))
    .then((stored) => {
      reading.delete(key);
      // A save made before the read finished is newer than what was read.
      if (!loaded.has(key)) loaded.set(key, stored);
      notify();
    });
}

/**
 * Which tabs the signed-in account put in the bar, in order. Kept on the
 * phone: Aurral stores no tab bar.
 */
export function useTabBarLayout() {
  const { user } = useAuth();
  const key = userKey(LAYOUT_KEYS.tabBar, user?.id ?? null);
  const stored = useSyncExternalStore(subscribe, () => loaded.get(key));

  useEffect(() => load(key), [key]);

  const saveLayout = useCallback(
    async (next: readonly TabBarEntry[]) => {
      const account = activeAccountId();
      const entries = next.map(({ id, enabled }) => ({ id, enabled }));
      await AsyncStorage.setItem(key, JSON.stringify(entries));
      loaded.set(key, entries);
      notify();
      settingsChanged(account);
    },
    [key],
  );

  return {
    entries: stored ?? DEFAULT_TAB_BAR,
    hydrated: stored !== undefined,
    saveLayout,
  };
}

/** The tabs in the bar beside Search, in order, for this account. */
export function useShownTabs(): TabId[] {
  const { entries } = useTabBarLayout();
  const canAccessPlaylists = useHasPermission()("accessPlaylists");
  return useMemo(
    () => shownTabs(entries, canAccessPlaylists),
    [entries, canAccessPlaylists],
  );
}

/** The Library screens that stand in for a tab left out of the bar. */
export const LIBRARY_ROW_ROUTES = {
  discover: "/(app)/(tabs)/(library)/discover",
  flow: "/(app)/(tabs)/(library)/flows",
  activity: "/(app)/(tabs)/(library)/activity",
} as const satisfies Record<LibraryRowTab, string>;

/**
 * Where a tab's first screen is now: its own tab, or the Library screen that
 * stands in for it when it's left out.
 */
export function useTabRootHref() {
  const shown = useShownTabs();
  return useCallback(
    (id: "discover" | "flow") =>
      shown.includes(id) ? tabHomeHref(id) : LIBRARY_ROW_ROUTES[id],
    [shown],
  );
}
