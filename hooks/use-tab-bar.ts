import { useCallback, useMemo } from "react";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import {
  createLayoutStore,
  useSectionLayout,
} from "@/hooks/use-section-layout";
import { LAYOUT_KEYS } from "@/lib/settings-sync";
import {
  normalizeTabBar,
  shownTabs,
  tabHomeHref,
  type LibraryRowTab,
  type TabId,
} from "@/lib/tab-bar";

const store = createLayoutStore(LAYOUT_KEYS.tabBar, normalizeTabBar);

/**
 * Which tabs the signed-in account put in the bar, in order. Kept on the
 * phone: Aurral stores no tab bar.
 */
export function useTabBarLayout() {
  const { sections: entries, hydrated, saveLayout } = useSectionLayout(store);
  return { entries, hydrated, saveLayout };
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
