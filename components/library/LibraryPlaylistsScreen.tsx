import { useCallback, useMemo, useState, type ReactElement } from "react";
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
import {
  FILTER_MENU_ICON,
  menuOptionSection,
} from "@/components/ui/MenuOptions";
import { nativeIcon } from "@/constants/icons";
import { useFlowStatusSuspense } from "@/hooks/flow";
import { sortPlaylists, usePlaylistSort } from "@/hooks/flow/use-playlist-sort";
import { notifyError } from "@/lib/feedback";
import { useIsOffline } from "@/lib/offline/network";
import { usePlaylistPlays } from "@/lib/playlist-plays";
import { useSavedIds, useSavedItems } from "@/lib/offline/saved-library";
import type { Flow, PlaylistStats, SharedPlaylist } from "@/lib/types/flow";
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
 * The playlists from the server, or with no connection, the ones saved on the
 * phone, as Library › Albums shows its saved albums by itself offline.
 */
function LibraryPlaylistsContent() {
  const router = useRouter();
  const [show, setShow] = useState<Show>("all");
  const [sort, setSort] = usePlaylistSort();
  const [isNaming, setIsNaming] = useState(false);
  const isOffline = useIsOffline();
  const showSaved = isOffline || show === "saved";

  const toolbar = useMemo(
    () => (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={nativeIcon("add")}
          accessibilityLabel="New Playlist"
          disabled={isOffline}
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
              // Offline, the server's list can't load.
              { key: "all", label: "All Playlists", disabled: isOffline },
              { key: "saved", label: "Saved Offline" },
            ],
            showSaved ? "saved" : show,
            setShow,
          )}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    ),
    [show, showSaved, sort, setSort, isOffline],
  );

  return (
    <>
      {toolbar}
      {/* The server's read suspends, and can't answer offline. */}
      {isOffline ? (
        <SavedPlaylists sort={sort} />
      ) : (
        <ServerPlaylists sort={sort} showSaved={showSaved} />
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
  sort,
  showSaved,
}: {
  sort: PlaylistSortMode;
  showSaved: boolean;
}) {
  const colors = useColors();
  // Before the suspending read, so the play times load alongside it.
  const plays = usePlaylistPlays();
  const { data, refetch } = useFlowStatusSuspense();
  const savedIds = useSavedIds("playlist");
  const sorted = useMemo(
    () =>
      sortPlaylists(
        [
          ...data.staticPlaylists.map(playlistEntry),
          ...data.flows.filter((flow) => flow.showInLibrary).map(flowEntry),
        ],
        sort,
        plays,
      ),
    [data.staticPlaylists, data.flows, sort, plays],
  );
  // Flows can't be saved offline.
  const entries = showSaved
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
      entries={entries}
      stats={data.staticPlaylistStats}
      flowStats={data.flowStats}
      showProgress
      showSaved={showSaved}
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
function SavedPlaylists({ sort }: { sort: PlaylistSortMode }) {
  const plays = usePlaylistPlays();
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

  return <PlaylistList entries={entries} showProgress={false} showSaved />;
}

function PlaylistList({
  entries,
  stats,
  flowStats,
  showProgress,
  showSaved,
  refreshControl,
}: {
  entries: Entry[];
  stats?: Record<string, PlaylistStats>;
  flowStats?: Record<string, PlaylistStats>;
  showProgress: boolean;
  showSaved: boolean;
  refreshControl?: ReactElement<typeof RefreshControl>;
}) {
  const colors = useColors();
  const router = useRouter();
  const renderItem = useCallback(
    ({ item: entry }: { item: Entry }) => (
      <View style={styles.cardWrap}>
        {entry.kind === "flow" ? (
          <FlowPlaylistCard
            flow={entry.flow}
            stats={flowStats?.[entry.id]}
            onPress={() =>
              router.push({ pathname: "/flow/[id]", params: { id: entry.id } })
            }
          />
        ) : (
          <PlaylistCard
            playlist={entry.playlist}
            stats={stats?.[entry.id]}
            showProgress={showProgress}
            onPress={() =>
              router.push({
                pathname: "/playlist/[id]",
                params: { id: entry.id },
              })
            }
          />
        )}
      </View>
    ),
    [stats, flowStats, showProgress, router],
  );

  return (
    <FlashList
      data={entries}
      renderItem={renderItem}
      keyExtractor={(entry) => entry.id}
      getItemType={(entry) => entry.kind}
      // A new sort opens at the top; see NO_SCROLL_ANCHOR.
      maintainVisibleContentPosition={NO_SCROLL_ANCHOR}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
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
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 32,
  },
  cardWrap: {
    paddingBottom: 12,
  },
  emptyWrap: {
    paddingTop: 60,
  },
});
