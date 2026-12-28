import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Stack, useRouter } from "expo-router";
import { EmptyState } from "@/components/library/EmptyState";
import {
  PLAYLIST_SORT_OPTIONS,
  type PlaylistSortMode,
} from "@/components/library/AlbumSortPicker";
import { sortMenu } from "@/components/library/LibraryListMenus";
import { NO_SCROLL_ANCHOR } from "@/components/library/ReleaseGrid";
import { FlowAccessGate } from "@/components/flow/FlowAccessGate";
import { NewPlaylistSheet } from "@/components/flow/NewPlaylistSheet";
import { FlowPlaylistCard, PlaylistCard } from "@/components/flow/PlaylistCard";
import { PlaylistGridCard } from "@/components/flow/PlaylistGridCard";
import { GridCell, gridListStyles } from "@/components/ui/GridCell";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import {
  FILTER_MENU_ICON,
  menuOptionSection,
} from "@/components/ui/MenuOptions";
import { nativeIcon } from "@/constants/icons";
import { useFlowStatus } from "@/hooks/flow";
import { sortPlaylists, usePlaylistSort } from "@/hooks/flow/use-playlist-sort";
import { useGridListView } from "@/hooks/use-grid-list-view";
import { notifyError } from "@/lib/feedback";
import { useIsOffline } from "@/lib/offline/network";
import { usePlaylistPlays, type PlaylistPlays } from "@/lib/playlist-plays";
import { useSavedIds, useSavedItems } from "@/lib/offline/saved-library";
import type {
  Flow,
  FlowStatusSnapshot,
  PlaylistStats,
  SharedPlaylist,
} from "@/lib/types/flow";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { useColors } from "@/hooks/use-colors";

export function LibraryPlaylistsScreen() {
  return (
    <FlowAccessGate
      permission="accessPlaylists"
      message="You don't have access to Playlists"
    >
      <LibraryPlaylistsContent />
    </FlowAccessGate>
  );
}

type Show = "all" | "saved";

/** One column of rows, or a grid of cards. */
type Layout = { isGrid: boolean; numColumns: number };

/**
 * A row of the list: a static playlist, or a flow with Show in Library on.
 * The fields beside it are what the sort reads.
 */
type Entry = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
} & (
  { kind: "playlist"; playlist: SharedPlaylist } | { kind: "flow"; flow: Flow }
);

const playlistEntry = (playlist: SharedPlaylist): Entry => ({
  kind: "playlist",
  playlist,
  id: playlist.id,
  name: playlist.name,
  createdAt: playlist.createdAt,
  updatedAt: playlist.updatedAt,
});

/** A flow sorts as new and as edited by its last refresh. */
const flowEntry = (flow: Flow): Entry => {
  const refreshedAt = flow.lastRunAt ?? flow.createdAt;
  return {
    kind: "flow",
    flow,
    id: flow.id,
    name: flow.name,
    createdAt: refreshedAt,
    updatedAt: refreshedAt,
  };
};

/**
 * How long the list waits for the server before it shows the saved playlists
 * alone. Shown at once, they would shift under a tap as the rest arrive.
 */
const SERVER_WAIT_MS = 3_000;

/** Stays true from the first time `waiting` lasts SERVER_WAIT_MS. */
function useHasWaited(waiting: boolean): boolean {
  const [hasWaited, setHasWaited] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setHasWaited(true), SERVER_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return hasWaited;
}

/**
 * The playlists from the server, or the ones saved on the phone, as Library ›
 * Albums shows its saved albums by itself offline. That's with no connection,
 * or while the server doesn't answer: a phone on a VPN counts as connected
 * with no way to reach it.
 */
function LibraryPlaylistsContent() {
  const router = useRouter();
  const [show, setShow] = useState<Show>("all");
  const [sort, setSort] = usePlaylistSort();
  const { isGrid, numColumns, viewMenuSection } = useGridListView(
    "library-playlists",
    "list",
  );
  const [isNaming, setIsNaming] = useState(false);
  // Read here, so the play times load alongside the playlists.
  const plays = usePlaylistPlays();
  const isOffline = useIsOffline();
  const savedIds = useSavedIds("playlist");
  const hasSaved = savedIds.size > 0;
  const { data, refetch } = useFlowStatus({
    enabled: !isOffline,
    hasFallback: hasSaved,
  });
  const hasWaited = useHasWaited(!data);
  const savedOnly =
    isOffline || (!data && hasSaved && (hasWaited || show === "saved"));
  const showSaved = savedOnly || show === "saved";

  const toolbar = useMemo(
    () => (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={nativeIcon("add")}
          accessibilityLabel="New Playlist"
          disabled={savedOnly}
          onPress={() => setIsNaming(true)}
        >
          New Playlist
        </Stack.Toolbar.Button>
        {sortMenu(PLAYLIST_SORT_OPTIONS, sort, setSort)}
        <Stack.Toolbar.Menu
          icon={FILTER_MENU_ICON}
          title="Filters"
          accessibilityLabel="Filter playlists"
        >
          {menuOptionSection<Show>(
            "Show",
            [
              // The server's list can't load.
              { key: "all", label: "All Playlists", disabled: savedOnly },
              { key: "saved", label: "Saved Offline" },
            ],
            showSaved ? "saved" : show,
            setShow,
          )}
          {viewMenuSection}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    ),
    [show, showSaved, sort, setSort, savedOnly, viewMenuSection],
  );

  return (
    <>
      {toolbar}
      {savedOnly ? (
        <SavedPlaylists
          sort={sort}
          plays={plays}
          isGrid={isGrid}
          numColumns={numColumns}
        />
      ) : data ? (
        <ServerPlaylists
          status={data}
          refetch={refetch}
          sort={sort}
          plays={plays}
          savedIds={showSaved ? savedIds : null}
          isGrid={isGrid}
          numColumns={numColumns}
        />
      ) : (
        <ScreenCenter loading />
      )}
      {isNaming ? (
        <NewPlaylistSheet
          opensPlaylist
          onCreated={(_name, playlistId) =>
            router.push({
              pathname: "/playlist/[id]",
              params: { id: playlistId },
            })
          }
          onFailed={(err) => notifyError("Couldn't create playlist", err)}
          onDismiss={() => setIsNaming(false)}
        />
      ) : null}
    </>
  );
}

function ServerPlaylists({
  status,
  refetch,
  sort,
  plays,
  savedIds,
  ...layout
}: {
  status: FlowStatusSnapshot;
  refetch: () => Promise<unknown>;
  sort: PlaylistSortMode;
  plays: PlaylistPlays;
  /** Set to list only these, for Saved Offline. */
  savedIds: ReadonlySet<string> | null;
} & Layout) {
  const colors = useColors();
  const sorted = useMemo(
    () =>
      sortPlaylists(
        [
          ...status.staticPlaylists.map(playlistEntry),
          ...status.flows.filter((flow) => flow.showInLibrary).map(flowEntry),
        ],
        sort,
        plays,
      ),
    [status.staticPlaylists, status.flows, sort, plays],
  );
  // Flows can't be saved offline.
  const entries = savedIds
    ? sorted.filter(
        (entry) => entry.kind === "playlist" && savedIds.has(entry.id),
      )
    : sorted;
  const { refreshing, onRefresh } = usePullToRefresh(
    refetch,
    "Couldn't refresh playlists",
  );

  return (
    <PlaylistList
      {...layout}
      entries={entries}
      stats={status.staticPlaylistStats}
      flowStats={status.flowStats}
      showProgress
      showSaved={!!savedIds}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.brand}
        />
      }
    />
  );
}

/**
 * Each playlist as it was saved. Each card opens the playlist's page, which
 * plays from the saved files offline. No server stats: how far the server
 * got with a playlist's downloads isn't known offline.
 */
function SavedPlaylists({
  sort,
  plays,
  ...layout
}: { sort: PlaylistSortMode; plays: PlaylistPlays } & Layout) {
  const saves = useSavedItems();
  const entries = useMemo(
    () =>
      sortPlaylists(
        saves.flatMap(({ item }) =>
          item.kind === "playlist" ? [playlistEntry(item.playlist)] : [],
        ),
        sort,
        plays,
      ),
    [saves, sort, plays],
  );

  return (
    <PlaylistList
      {...layout}
      entries={entries}
      showProgress={false}
      showSaved
    />
  );
}

function PlaylistList({
  entries,
  stats,
  flowStats,
  showProgress,
  showSaved,
  refreshControl,
  isGrid,
  numColumns,
}: {
  entries: Entry[];
  stats?: Record<string, PlaylistStats>;
  flowStats?: Record<string, PlaylistStats>;
  showProgress: boolean;
  showSaved: boolean;
  refreshControl?: ReactElement<typeof RefreshControl>;
} & Layout) {
  const colors = useColors();
  const router = useRouter();
  const renderItem = useCallback(
    ({ item: entry }: { item: Entry }) => {
      const isFlow = entry.kind === "flow";
      const card = {
        stats: (isFlow ? flowStats : stats)?.[entry.id],
        onPress: () =>
          router.push({
            pathname: isFlow ? "/flow/[id]" : "/playlist/[id]",
            params: { id: entry.id },
          }),
      };
      if (isGrid) {
        return (
          <GridCell>
            {entry.kind === "flow" ? (
              <PlaylistGridCard kind="flow" collection={entry.flow} {...card} />
            ) : (
              <PlaylistGridCard
                kind="playlist"
                collection={entry.playlist}
                {...card}
              />
            )}
          </GridCell>
        );
      }
      return (
        <View style={styles.cardWrap}>
          {entry.kind === "flow" ? (
            <FlowPlaylistCard flow={entry.flow} {...card} />
          ) : (
            <PlaylistCard
              playlist={entry.playlist}
              showProgress={showProgress}
              {...card}
            />
          )}
        </View>
      );
    },
    [stats, flowStats, showProgress, isGrid, router],
  );

  return (
    <FlashList
      key={isGrid ? "grid" : "list"}
      data={entries}
      renderItem={renderItem}
      keyExtractor={(entry) => entry.id}
      getItemType={(entry) => entry.kind}
      numColumns={numColumns}
      // A new sort opens at the top; see NO_SCROLL_ANCHOR.
      maintainVisibleContentPosition={NO_SCROLL_ANCHOR}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        ...(isGrid ? gridListStyles.grid : styles.rows),
        ...styles.listContent,
        backgroundColor: colors.background,
      }}
      ListEmptyComponent={
        <View style={styles.emptyWrap}>
          {showSaved ? (
            <EmptyState
              icon="saveOffline"
              message="No playlists saved offline"
            />
          ) : (
            <EmptyState
              icon="playlist"
              message="No playlists yet. Tap + to make one, or add a track from an album or flow."
            />
          )}
        </View>
      }
      refreshControl={refreshControl}
    />
  );
}

const styles = StyleSheet.create({
  rows: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  listContent: {
    paddingBottom: 32,
  },
  cardWrap: {
    paddingBottom: 12,
  },
  emptyWrap: {
    paddingTop: 60,
  },
});
