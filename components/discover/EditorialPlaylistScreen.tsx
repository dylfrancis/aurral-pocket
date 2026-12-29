import { useCallback, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Stack, useLocalSearchParams } from "expo-router";

import { ScrollHeaderTitle } from "@/components/detail/ScrollHeaderTitle";
import { DetailHero } from "@/components/detail/DetailHero";
import { ListStatus } from "@/components/detail/ListStatus";
import { EmptyState } from "@/components/library/EmptyState";
import {
  TrackActionsSheet,
  useTrackActions,
} from "@/components/library/TrackActionsSheet";
import { IconButton } from "@/components/ui/IconButton";
import { PLAY_ROW_HEIGHT, PlayRow } from "@/components/ui/PlayRow";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { Text } from "@/components/ui/Text";
import { nativeIcon } from "@/constants/icons";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import {
  useAddEditorialPlaylist,
  useEditorialPlaylist,
} from "@/hooks/discover/use-editorial-playlists";
import { usePlaylistDownloads } from "@/hooks/discover/use-playlist-downloads";
import {
  pageLookups,
  useEditorialPlayback,
  useRowLinks,
} from "@/hooks/discover/use-editorial-rows";
import { useOpenPlaylist } from "@/hooks/flow/use-open-playlist";
import {
  useQueueActions,
  type QueuePlace,
} from "@/hooks/library/use-queue-actions";
import { ApiError } from "@/lib/api/client";
import {
  editorialContext,
  editorialRowItem,
  editorialRows,
  type EditorialTrackItem,
} from "@/lib/discover/editorial-queue";
import { formatTrackCount } from "@/lib/discover/format";
import { songPageLinks } from "@/lib/song-links";
import type { BrowseProvider } from "@/lib/types/search";
import { BrowseTrackRow } from "./BrowseTrackRow";
import { EditorialArtwork } from "./EditorialArtwork";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import { useColors } from "@/hooks/use-colors";
import { useDetailScroll } from "@/hooks/use-detail-scroll";
import { useHeroCoverSize } from "@/hooks/use-hero-cover-size";

const GONE_MESSAGE: Record<BrowseProvider, string> = {
  deezer: "Deezer no longer has this playlist",
  discovery: "This playlist was replaced by a newer one",
  mix: "This mix was replaced by a newer one",
  community: "This playlist is no longer public",
};

type RouteParams = {
  provider: BrowseProvider;
  id: string;
  name?: string;
  artworkUrl?: string;
  trackCount?: string;
};

/** Laid out like an album, whose missing songs play as previews. */
export function EditorialPlaylistScreen() {
  const colors = useColors();
  const coverSize = useHeroCoverSize();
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

  const { lookupRowId, openRowArtist, openRowAlbum } = useRowLinks();

  const trackItems = useMemo(
    () => (playlist ? editorialRows(playlist) : []),
    [playlist],
  );
  const name = playlist?.name ?? params.name ?? "";
  const context = useMemo(
    () => editorialContext({ provider, id, name }),
    [provider, id, name],
  );
  const { play, playRow } = useEditorialPlayback(trackItems, context);

  const trackActions = useTrackActions();
  const openRowActions = useCallback(
    (row: EditorialTrackItem) => {
      const item = editorialRowItem(row);
      const links = songPageLinks(item, context);
      trackActions.openItem(item, context, {
        title: row.track.trackName,
        links,
        extras: pageLookups(row, links, { openRowAlbum, openRowArtist }),
      });
    },
    [trackActions, context, openRowAlbum, openRowArtist],
  );
  const { queueSong } = useQueueActions();
  const queueRow = useCallback(
    (row: EditorialTrackItem, place: QueuePlace) => {
      const item = editorialRowItem(row);
      if (item) void queueSong({ item, album: context }, place);
    },
    [queueSong, context],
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
        isLookingUpLink={lookupRowId === item.id}
        onPress={playRow}
        onOpenActions={openRowActions}
        onQueue={queueRow}
        onDownload={canDownload ? downloadOne : undefined}
        downloadState={downloads.states[item.id]}
      />
    ),
    [
      trackItems.length,
      lookupRowId,
      playRow,
      openRowActions,
      queueRow,
      canDownload,
      downloadOne,
      downloads.states,
    ],
  );

  const { scrollY, scrollProps } = useDetailScroll();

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
        {...scrollProps}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <DetailHero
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
            </DetailHero>
            <PlayRow
              title={name}
              disabled={trackItems.length === 0}
              onPlay={() => play({ shuffled: false })}
              onShuffle={() => play({ shuffled: true })}
            >
              {/* Someone who can't save playlists gets Play and Shuffle
                  pills. */}
              {!hasPlaylistAccess ? null : libraryPlaylistId ? (
                <IconButton
                  variant="tinted"
                  icon="openInLibrary"
                  size={PLAY_ROW_HEIGHT}
                  accessibilityLabel={`Open ${name} in your Library`}
                  onPress={() => void openInLibrary(libraryPlaylistId)}
                />
              ) : (
                // Only a loaded playlist says whether this makes a second
                // copy.
                <IconButton
                  variant="tinted"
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
          <ListStatus
            loading={isPending}
            message="This playlist has no tracks"
          />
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
  listHeader: {
    paddingTop: 24,
  },
  description: {
    textAlign: "center",
  },
});
