import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/contexts/auth-context";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import {
  DEFAULT_TAB_BAR,
  normalizeTabBar,
  shownTabs,
  tabHomeHref,
  type LibraryRowTab,
  type TabBarEntry,
  type TabId,
} from "@/lib/tab-bar";

const STORAGE_KEY_PREFIX = "tabBar";

const storageKey = (userId: number | null) =>
  userId ? `${STORAGE_KEY_PREFIX}:${userId}` : STORAGE_KEY_PREFIX;

// Each account's bar once read, shared so a save reaches every reader and a
// later mount has it on its first render: the tab bar can't change after it.
const loaded = new Map<number | null, readonly TabBarEntry[]>();
const reading = new Set<number | null>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function load(userId: number | null) {
  if (loaded.has(userId) || reading.has(userId)) return;
  reading.add(userId);
  void AsyncStorage.getItem(storageKey(userId))
    .then((raw) => normalizeTabBar(raw ? JSON.parse(raw) : null))
    .catch(() => normalizeTabBar(null))
    .then((stored) => {
      reading.delete(userId);
      // A save made before the read finished is newer than what was read.
      if (!loaded.has(userId)) loaded.set(userId, stored);
      notify();
    });
}

/**
 * Which tabs the signed-in account put in the bar, in order. Kept on the
 * phone: Aurral stores no tab bar.
 */
export function useTabBarLayout() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const stored = useSyncExternalStore(subscribe, () => loaded.get(userId));

  useEffect(() => load(userId), [userId]);

  const saveLayout = useCallback(
    async (next: readonly TabBarEntry[]) => {
      const entries = next.map(({ id, enabled }) => ({ id, enabled }));
      await AsyncStorage.setItem(storageKey(userId), JSON.stringify(entries));
      loaded.set(userId, entries);
      notify();
    },
    [userId],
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
