import { useCallback, useEffect, useMemo } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { ScrollHeaderTitle } from "@/components/artist/ArtistDetailLayout";
import { CollectionHero } from "@/components/flow/CollectionPage";
import { EmptyState } from "@/components/library/EmptyState";
import {
  TrackActionsSheet,
  useTrackActions,
} from "@/components/library/TrackActionsSheet";
import { CircleButton } from "@/components/ui/CircleButton";
import { PLAY_ROW_HEIGHT, PlayRow } from "@/components/ui/PlayRow";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { Text } from "@/components/ui/Text";
import { IS_IOS } from "@/constants/platform";
import { nativeIcon } from "@/constants/icons";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import {
  useAddEditorialPlaylist,
  useEditorialPlaylist,
} from "@/hooks/discover/use-editorial-playlists";
import { usePlaylistDownloads } from "@/hooks/discover/use-playlist-downloads";
import {
  editorialRowItem,
  rowPlayerId,
  useRowLinks,
} from "@/hooks/discover/use-preview-rows";
import { useOpenPlaylist } from "@/hooks/flow/use-open-playlist";
import { stopPreviewClip } from "@/hooks/library/use-audio-preview";
import {
  useQueueActions,
  type QueuePlace,
} from "@/hooks/library/use-queue-actions";
import { useStartQueue } from "@/hooks/player/use-start-queue";
import { ApiError } from "@/lib/api/client";
import {
  editorialClipItem,
  editorialContext,
  editorialQueue,
} from "@/lib/discover/editorial-queue";
import { formatTrackCount } from "@/lib/discover/format";
import { playItem, togglePlayback, useCurrentTrack } from "@/lib/player/player";
import type { BrowseProvider } from "@/lib/types/search";
import { BrowseTrackRow } from "./BrowseTrackRow";
import { EditorialArtwork } from "./EditorialArtwork";
import type { EditorialTrackItem } from "./EditorialTrackRow";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import { useColors } from "@/hooks/use-colors";
import { useHeroCoverSize } from "@/hooks/use-hero-cover-size";

const GONE_MESSAGE: Record<BrowseProvider, string> = {
  deezer: "Deezer no longer has this playlist",
  discovery: "This playlist was replaced by a newer one",
  mix: "This mix was replaced by a newer one",
};

type RouteParams = {
  provider: BrowseProvider;
  id: string;
  name?: string;
  artworkUrl?: string;
  trackCount?: string;
};

/** Laid out like an album: Play takes the Library's songs; the rest are grayed. */
export function EditorialPlaylistScreen() {
  const colors = useColors();
  const coverSize = useHeroCoverSize();
  const insets = useSafeAreaInsets();
  // Only iOS scrolls under its translucent header.
  const headerHeight = useHeaderHeight();
  const headerPaddingTop = (IS_IOS ? headerHeight : 0) + 24;
  const params = useLocalSearchParams<RouteParams>();
  const { provider, id } = params;

  const {
    data: playlist,
    error,
    isPending,
    refetch,
  } = useEditorialPlaylist(provider, id);
  const addPlaylist = useAddEditorialPlaylist(provider, id);
  const openInLibrary = useOpenPlaylist();
  const hasPermission = useHasPermission();
  const hasPlaylistAccess = hasPermission("accessPlaylists");
  const canDownload = hasPermission("addAlbum");

  // Leaving the page must not leave a clip playing behind it.
  useEffect(() => () => stopPreviewClip(), []);
  const { lookupRowId, openRowArtist, openRowAlbum } =
    useRowLinks(stopPreviewClip);

  const trackItems = useMemo<EditorialTrackItem[]>(
    () =>
      (playlist?.tracks ?? []).map((track, index) => ({
        id: `${provider}-${id}-${index}`,
        track,
      })),
    [playlist?.tracks, provider, id],
  );
  const hasLibrarySongs = trackItems.some(({ track }) => !!track.owned);

  const startQueue = useStartQueue();
  const playLibrarySongs = useCallback(
    (options: { shuffled?: boolean; startId?: string } = {}) => {
      if (!playlist) return;
      // Built at the tap: each URL carries the session token.
      void startQueue(
        editorialQueue(playlist),
        editorialContext(playlist),
        options,
      );
    },
    [playlist, startQueue],
  );

  const currentId = useCurrentTrack()?.id ?? null;
  const handleRowPress = useCallback(
    (item: EditorialTrackItem) => {
      void Haptics.selectionAsync();
      const playerId = rowPlayerId(item);
      if (playerId === currentId) {
        void togglePlayback();
        return;
      }
      if (item.track.owned) {
        playLibrarySongs({ startId: playerId });
        return;
      }
      const clip = editorialClipItem(item.id, item.track);
      if (clip) void playItem(clip);
    },
    [currentId, playLibrarySongs],
  );

  const trackActions = useTrackActions();
  const name = playlist?.name ?? params.name ?? "";
  const openRowActions = useCallback(
    (item: EditorialTrackItem) => {
      trackActions.openItem(
        editorialRowItem(item),
        editorialContext({ name: name }),
        {
          title: item.track.trackName,
          // A clip is only a cut of the song, not a file to keep.
          canSaveOffline: !!item.track.owned,
        },
      );
    },
    [trackActions, name],
  );
  const { queueSong } = useQueueActions();
  const queueRow = useCallback(
    (row: EditorialTrackItem, place: QueuePlace) => {
      const item = editorialRowItem(row);
      if (item) {
        void queueSong(
          { item, album: editorialContext({ name: name }) },
          place,
        );
      }
    },
    [queueSong, name],
  );
  useBackSwipeStrip();

  const downloads = usePlaylistDownloads(trackItems);
  const { downloadOne } = downloads;

  const renderItem = useCallback(
    ({ item, index }: { item: EditorialTrackItem; index: number }) => (
      <BrowseTrackRow
        item={item}
        position={index + 1}
        highestNumber={trackItems.length}
        playerId={rowPlayerId(item)}
        isLookingUpLink={lookupRowId === item.id}
        onPress={handleRowPress}
        onOpenActions={openRowActions}
        onQueue={queueRow}
        onOpenArtist={openRowArtist}
        onOpenAlbum={openRowAlbum}
        onDownload={canDownload ? downloadOne : undefined}
        downloadState={downloads.states[item.id]}
      />
    ),
    [
      trackItems.length,
      lookupRowId,
      handleRowPress,
      openRowActions,
      queueRow,
      openRowArtist,
      openRowAlbum,
      canDownload,
      downloadOne,
      downloads.states,
    ],
  );

  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  if (!playlist && !isPending) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <ScreenCenter>
        <EmptyState
          icon="warning"
          message={
            notFound
              ? (GONE_MESSAGE[provider] ??
                "This playlist is no longer available")
              : "Couldn't load this playlist"
          }
          actionLabel={notFound ? undefined : "Try Again"}
          onAction={notFound ? undefined : () => void refetch()}
        />
      </ScreenCenter>
    );
  }

  // A deep link has no card to paint the header from.
  if (!name) return <ScreenCenter loading />;

  const trackCount = playlist?.tracks.length ?? Number(params.trackCount ?? 0);
  const metaLine = [playlist?.curator, formatTrackCount(trackCount)]
    .filter(Boolean)
    .join(" · ");
  const libraryPlaylistId = playlist?.libraryPlaylistId;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollHeaderTitle name={name} scrollY={scrollY} />
      {canDownload && downloads.missingCount > 0 ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu
            icon={nativeIcon("more")}
            accessibilityLabel="More actions"
          >
            <Stack.Toolbar.MenuAction
              icon={nativeIcon("download")}
              disabled={downloads.isDownloadingMissing}
              onPress={downloads.downloadMissing}
            >
              {`Download Missing Songs (${downloads.missingCount})`}
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      ) : null}
      <Animated.FlatList
        data={trackItems}
        renderItem={renderItem}
        keyExtractor={(item: EditorialTrackItem) => item.id}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListHeaderComponent={
          <View style={{ paddingTop: headerPaddingTop }}>
            <CollectionHero
              name={name}
              artwork={
                <EditorialArtwork
                  name={name}
                  coverUrl={playlist?.artworkUrl ?? params.artworkUrl ?? null}
                  size={coverSize}
                  radius={12}
                />
              }
            >
              {playlist?.description ? (
                <Text
                  variant="body"
                  numberOfLines={3}
                  style={[styles.description, { color: colors.subtle }]}
                >
                  {playlist.description}
                </Text>
              ) : null}
              {metaLine ? <Text variant="caption">{metaLine}</Text> : null}
            </CollectionHero>
            <PlayRow
              title={name}
              disabled={!hasLibrarySongs}
              onPlay={() => playLibrarySongs({ shuffled: false })}
              onShuffle={() => playLibrarySongs({ shuffled: true })}
            >
              {/* The spacer keeps Play centered for someone who can't save
                  playlists. */}
              {!hasPlaylistAccess ? (
                <View style={styles.circleSpacer} />
              ) : libraryPlaylistId ? (
                <CircleButton
                  icon="openInLibrary"
                  size={PLAY_ROW_HEIGHT}
                  accessibilityLabel={`Open ${name} in your Library`}
                  onPress={() => {
                    stopPreviewClip();
                    void openInLibrary(libraryPlaylistId);
                  }}
                />
              ) : (
                // Only a loaded playlist says whether this makes a second
                // copy.
                <CircleButton
                  icon="addToLibrary"
                  size={PLAY_ROW_HEIGHT}
                  accessibilityLabel={`Add ${name} to your Library`}
                  disabled={!playlist || addPlaylist.isPending}
                  onPress={() => addPlaylist.mutate()}
                />
              )}
            </PlayRow>
          </View>
        }
        ListEmptyComponent={
          isPending ? (
            <ActivityIndicator style={styles.loader} color={colors.brand} />
          ) : (
            <Text variant="caption" style={styles.emptyText}>
              This playlist has no tracks
            </Text>
          )
        }
      />
      <TrackActionsSheet
        target={trackActions.target}
        onClose={trackActions.close}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  description: {
    textAlign: "center",
  },
  circleSpacer: {
    width: PLAY_ROW_HEIGHT,
    height: PLAY_ROW_HEIGHT,
  },
  loader: {
    paddingVertical: 32,
  },
  emptyText: {
    textAlign: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
});
