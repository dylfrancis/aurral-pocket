import { useCallback, useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Stack, useRouter, type ErrorBoundaryProps } from "expo-router";
import * as Burnt from "burnt";
import Add from "@expo/material-symbols/add.xml";
import { EmptyState } from "@/components/library/EmptyState";
import { PLAYLIST_SORT_OPTIONS } from "@/components/library/AlbumSortPicker";
import { sortMenu } from "@/components/library/LibraryListMenus";
import { NO_SCROLL_ANCHOR } from "@/components/library/ReleaseGrid";
import { FlowAccessGate } from "@/components/flow/FlowAccessGate";
import { NewPlaylistSheet } from "@/components/flow/NewPlaylistSheet";
import { PlaylistCard } from "@/components/flow/PlaylistCard";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";
import {
  FILTER_MENU_ICON,
  menuOptionSection,
} from "@/components/ui/MenuOptions";
import { IS_IOS } from "@/constants/platform";
import { useFlowStatusSuspense } from "@/hooks/flow";
import { sortPlaylists, usePlaylistSort } from "@/hooks/flow/use-playlist-sort";
import { useIsOffline } from "@/lib/offline/network";
import { useSavedIds } from "@/lib/offline/saved-library";
import type { SharedPlaylist } from "@/lib/types/flow";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { useColors } from "@/hooks/use-colors";

export default function LibraryPlaylistsScreen() {
  return (
    <FlowAccessGate message="You don't have access to Playlists">
      <LibraryPlaylistsContent />
    </FlowAccessGate>
  );
}

type Show = "all" | "saved";

function LibraryPlaylistsContent() {
  const colors = useColors();
  const router = useRouter();
  const { data, refetch } = useFlowStatusSuspense();
  const [show, setShow] = useState<Show>("all");
  const [sort, setSort] = usePlaylistSort();
  const [isNaming, setIsNaming] = useState(false);
  const isOffline = useIsOffline();
  const savedIds = useSavedIds("playlist");
  const showSaved = show === "saved";
  const sorted = useMemo(
    () => sortPlaylists(data.staticPlaylists, sort),
    [data.staticPlaylists, sort],
  );
  const playlists = showSaved
    ? sorted.filter((playlist) => savedIds.has(playlist.id))
    : sorted;

  const toolbar = useMemo(
    () => (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={IS_IOS ? "plus" : Add}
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
              { key: "all", label: "All Playlists" },
              { key: "saved", label: "Saved Offline" },
            ],
            show,
            setShow,
          )}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    ),
    [show, sort, setSort, isOffline],
  );

  const { refreshing, onRefresh } = usePullToRefresh(
    refetch,
    "Couldn't refresh playlists",
  );

  const { staticPlaylistStats } = data;
  const renderItem = useCallback(
    ({ item: playlist }: { item: SharedPlaylist }) => (
      <View style={styles.cardWrap}>
        <PlaylistCard
          playlist={playlist}
          stats={staticPlaylistStats?.[playlist.id]}
          onPress={() =>
            router.push({
              pathname: "/playlist/[id]",
              params: { id: playlist.id },
            })
          }
        />
      </View>
    ),
    [staticPlaylistStats, router],
  );

  return (
    <>
      {toolbar}
      <FlashList
        data={playlists}
        renderItem={renderItem}
        keyExtractor={(playlist) => playlist.id}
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
                icon="arrow-down-circle-outline"
                message="No playlists saved offline"
              />
            ) : (
              <EmptyState
                icon="list-outline"
                message="No playlists yet. Tap + to make one, or add a track from an album or flow."
              />
            )}
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brand}
          />
        }
      />
      {isNaming ? (
        <NewPlaylistSheet
          opensPlaylist
          onCreated={(_name, playlistId) =>
            router.push({
              pathname: "/playlist/[id]",
              params: { id: playlistId },
            })
          }
          onFailed={(err) =>
            Burnt.toast({
              title: "Couldn't create playlist",
              message: (err as Error)?.message,
              preset: "error",
            })
          }
          onDismiss={() => setIsNaming(false)}
        />
      ) : null}
    </>
  );
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load playlists" />;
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
