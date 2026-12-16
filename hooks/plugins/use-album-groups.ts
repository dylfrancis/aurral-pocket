import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useHasPluginAlbumGroups } from "@/hooks/plugins/use-plugin-actions";
import {
  hasAlbumGroupMatches,
  isAlbumGroupsView,
  type AlbumGroupsView,
} from "@/lib/album-groups";
import { getAlbumGroups } from "@/lib/api/plugins";
import { pluginKeys } from "@/lib/query-keys";
import { AppStorage } from "@/lib/storage";
import type { AlbumGroup } from "@/lib/types/plugins";

// Only an admin on the web changes plugins, so a few minutes' lag is fine, and
// coming back to the app doesn't ask the plugin again.
const ALBUM_GROUPS_STALE_MS = 5 * 60_000;

const NO_GROUPS: AlbumGroup[] = [];

export type AlbumGroupTabs = {
  /** The plugin's name for its view, such as "By work". */
  tab: string;
  view: AlbumGroupsView;
  choose: (view: AlbumGroupsView) => void;
};

// The stored choice, kept so each album page opens on it at once.
let storedView: AlbumGroupsView | null = null;
let pendingView: Promise<void> | null = null;

/** The choice now, read from storage once. A choice made meanwhile wins. */
async function loadView(): Promise<AlbumGroupsView> {
  pendingView ??= AppStorage.getAlbumGroupsView().then((stored) => {
    storedView ??= isAlbumGroupsView(stored) ? stored : "groups";
  });
  await pendingView;
  return storedView ?? "groups";
}

/** Forgets the copy in memory, as a fresh launch would. For tests. */
export function resetAlbumGroupsViewForTests(): void {
  storedView = null;
  pendingView = null;
}

/** Which of the two tabs shows, remembered across albums. */
function useAlbumGroupsView() {
  const [view, setView] = useState<AlbumGroupsView>(
    () => storedView ?? "groups",
  );
  useEffect(() => {
    let cancelled = false;
    void loadView().then((stored) => {
      if (!cancelled) setView(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const choose = useCallback((next: AlbumGroupsView) => {
    storedView = next;
    setView(next);
    void AppStorage.setAlbumGroupsView(next);
  }, []);
  return [view, choose] as const;
}

/**
 * A plugin's groups for a Library album, as the web's album page shows them.
 * Asked only when a plugin groups albums. The plain list shows meanwhile, and
 * stays when the plugin fails or groups none of `trackIds`, the Library
 * tracks the page lists.
 */
export function useAlbumGroups(
  albumId: string | undefined,
  trackIds: readonly string[],
  { previewing = false }: { previewing?: boolean } = {},
): { groups: AlbumGroup[]; tabs: AlbumGroupTabs | null } {
  const hasAlbumGroups = useHasPluginAlbumGroups();
  const { data } = useQuery({
    queryKey: pluginKeys.albumGroups(albumId ?? ""),
    queryFn: ({ signal }) => getAlbumGroups(albumId!, signal),
    enabled: !!albumId && hasAlbumGroups,
    staleTime: ALBUM_GROUPS_STALE_MS,
    retry: false,
  });
  const [view, choose] = useAlbumGroupsView();

  // Callers build the ids inline, so they're compared by their contents.
  const idsKey = trackIds.join("\n");
  const hasMatches = useMemo(
    () =>
      hasAlbumGroupMatches(
        data?.groups ?? NO_GROUPS,
        new Set(idsKey ? idsKey.split("\n") : []),
      ),
    [data, idsKey],
  );
  // Groups name the Library's tracks, so an edition preview lists none.
  const tab = hasMatches && !previewing ? (data?.tab ?? null) : null;
  return useMemo(
    () => ({
      groups:
        tab && view === "groups" ? (data?.groups ?? NO_GROUPS) : NO_GROUPS,
      tabs: tab ? { tab, view, choose } : null,
    }),
    [tab, view, choose, data],
  );
}
