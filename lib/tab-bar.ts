import type { HasPermission } from "@/lib/permissions";
import type { Permission } from "@/lib/types/auth";

/** The places the tab bar can show, Search aside: it always shows. */
export const TAB_IDS = [
  "discover",
  "library",
  "flow",
  "activity",
  "favorites",
  "playlists",
  "recent",
  "offline",
] as const;

export type TabId = (typeof TAB_IDS)[number];

export type TabBarEntry = { id: TabId; enabled: boolean };

/** Both platforms' bars hold five tabs. */
export const MAX_TABS = 5;

/** Search always takes one of the five. */
export const MAX_CHOSEN_TABS = MAX_TABS - 1;

/** Always in the bar, so a tab left out stays reachable from Library. */
export const LOCKED_TAB: TabId = "library";

/** The permission a tab's screens need: they answer 403 without it. */
const TAB_PERMISSIONS: Partial<Record<TabId, Permission>> = {
  flow: "accessFlows",
  playlists: "accessPlaylists",
};

/** Tabs that become a row at the top of Library home when they're left out. */
export const LIBRARY_ROW_TABS = ["discover", "flow", "activity"] as const;

export type LibraryRowTab = (typeof LIBRARY_ROW_TABS)[number];

const isLibraryRowTab = (id: TabId): id is LibraryRowTab =>
  LIBRARY_ROW_TABS.some((rowTab) => rowTab === id);

/** Each tab's route group under `app/(app)/(tabs)`. */
export const TAB_GROUPS = {
  discover: "(discover)",
  library: "(library)",
  flow: "(flow)",
  activity: "(activity)",
  favorites: "(favorites)",
  playlists: "(playlists)",
  recent: "(recent)",
  offline: "(offline)",
} as const satisfies Record<TabId, string>;

/** Each tab's first screen. Activity opens on its Queue. */
export function tabHomeHref(id: TabId) {
  return id === "activity"
    ? "/(app)/(tabs)/(activity)/queue"
    : (`/(app)/(tabs)/${TAB_GROUPS[id]}` as const);
}

/** What the Tab Bar editor and Library's rows call each tab. */
export const TAB_LABELS: Record<TabId, string> = {
  discover: "Discover",
  library: "Library",
  flow: "Flows",
  activity: "Activity",
  favorites: "Favorites",
  playlists: "Playlists",
  recent: "Recently Played",
  offline: "Offline",
};

/** The bar Reset to Default puts back, and every account starts with. */
export const DEFAULT_TAB_BAR: readonly TabBarEntry[] = TAB_IDS.map((id) => ({
  id,
  enabled:
    id === "discover" || id === "library" || id === "flow" || id === "activity",
}));

const isTabId = (value: unknown): value is TabId =>
  TAB_IDS.some((id) => id === value);

/**
 * Reads a stored layout. Unknown and repeated ids are dropped, a tab added
 * since it was saved joins after its default neighbor turned off, and Library
 * is always on.
 */
export function normalizeTabBar(value: unknown): TabBarEntry[] {
  if (!Array.isArray(value)) return DEFAULT_TAB_BAR.map((tab) => ({ ...tab }));
  const remaining = new Set<TabId>(TAB_IDS);
  const entries: TabBarEntry[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const { id, enabled } = raw as Record<string, unknown>;
    if (!isTabId(id) || !remaining.has(id)) continue;
    remaining.delete(id);
    entries.push({ id, enabled: enabled === true });
  }
  TAB_IDS.forEach((id, index) => {
    if (!remaining.has(id)) return;
    const before = TAB_IDS[index - 1];
    const at = entries.findIndex((entry) => entry.id === before);
    entries.splice(at + 1, 0, { id, enabled: false });
  });
  return entries.map((entry) =>
    entry.id === LOCKED_TAB ? { ...entry, enabled: true } : entry,
  );
}

/** Whether this account may see the tab at all. */
export function canShowTab(id: TabId, hasPermission: HasPermission) {
  const permission = TAB_PERMISSIONS[id];
  return !permission || hasPermission(permission);
}

/**
 * The tabs shown beside Search, in order: on, allowed and at most four. A bar
 * saved without Flows can run over when it returns: the last go, never Library.
 */
export function shownTabs(
  entries: readonly TabBarEntry[],
  hasPermission: HasPermission,
): TabId[] {
  const tabs = entries
    .filter((entry) => entry.enabled && canShowTab(entry.id, hasPermission))
    .map((entry) => entry.id);
  for (let at = tabs.length - 1; tabs.length > MAX_CHOSEN_TABS; at -= 1) {
    if (tabs[at] !== LOCKED_TAB) tabs.splice(at, 1);
  }
  return tabs;
}

/**
 * The tabs left out of the bar that Library lists at the top of its home, in
 * the bar's order.
 */
export function libraryRowTabs(
  entries: readonly TabBarEntry[],
  hasPermission: HasPermission,
): LibraryRowTab[] {
  const shown = shownTabs(entries, hasPermission);
  return entries
    .map((entry) => entry.id)
    .filter(isLibraryRowTab)
    .filter((id) => canShowTab(id, hasPermission) && !shown.includes(id));
}

/**
 * Where Search goes among the shown tabs: last on iOS, and third on Android,
 * after Discover and Library in the default bar.
 */
export function searchIndex(tabCount: number, isIos: boolean) {
  return isIos ? tabCount : Math.min(2, tabCount);
}

/**
 * Puts the edited tabs back into the stored bar. A tab the account can't see
 * keeps its slot and switch, for when it gains access.
 */
export function withEditedTabs(
  entries: readonly TabBarEntry[],
  edited: readonly TabBarEntry[],
): TabBarEntry[] {
  const pending = [...edited];
  const editedIds = new Set(edited.map((entry) => entry.id));
  return entries.map((entry) =>
    editedIds.has(entry.id) ? (pending.shift() ?? entry) : entry,
  );
}
