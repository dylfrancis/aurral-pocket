import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useRouter } from "expo-router";
import { useItemActions } from "@/components/actions/item-actions-context";
import { savedAlbumTarget } from "@/components/actions/targets";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { EmptyState } from "@/components/library/EmptyState";
import { NO_SCROLL_ANCHOR } from "@/components/library/ReleaseGrid";
import {
  TrackActionsSheet,
  useTrackActions,
} from "@/components/library/TrackActionsSheet";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { PlayerArtwork } from "@/components/player/PlayerArtwork";
import { MediaRow } from "@/components/ui/MediaRow";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { getFlowArtworkPath } from "@/lib/api/flow";
import { formatBytes, saveStatusLine } from "@/lib/offline/format";
import { savedAlbumRoute } from "@/lib/offline/saved-routes";
import {
  OFFLINE,
  SAVED_SONGS,
  offlineQueue,
  usePlaySavedSongs,
} from "@/hooks/offline/use-play-saved-songs";
import {
  useQueueActions,
  type QueuePlace,
} from "@/hooks/library/use-queue-actions";
import { useStartQueue } from "@/hooks/player/use-start-queue";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import { ListPlayRow } from "@/components/library/ListPlayRow";
import { albumCoverHints } from "@/hooks/player/queue-covers";
import { toPlayableTrack, type SavedTrack } from "@/lib/player/saved-queue";
import {
  useSavedBytes,
  useSavedItems,
  type SavedAlbum,
  type SavedPlaylist,
  type SavedSong,
  type SaveStatus,
} from "@/lib/offline/saved-library";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import { useColors } from "@/hooks/use-colors";

type OfflineRow =
  | { type: "header"; title: string }
  | { type: "album"; save: SaveStatus; album: SavedAlbum }
  | { type: "playlist"; save: SaveStatus; playlist: SavedPlaylist }
  | { type: "song"; save: SaveStatus; song: SavedSong };

/**
 * Library › Offline: what's saved on the phone. It reads only the phone's own
 * record, so it opens with no connection, and each row opens a page that
 * plays from the saved files.
 *
 * Only the rows on screen are drawn: Favorites can save a thousand songs
 * here, and each file saved redraws the list.
 */
export function OfflineScreen() {
  const colors = useColors();
  const router = useRouter();
  const itemActions = useItemActions();
  const saves = useSavedItems();
  const { rows, savedSongs } = useMemo(() => offlineRows(saves), [saves]);
  // A song saved on its own and with its album is on the phone once.
  const totalBytes = useSavedBytes();
  const playSongs = usePlaySavedSongs();
  const startQueue = useStartQueue();
  // Built at the tap: a URL carries the session token.
  const playEverything = (shuffled: boolean) =>
    void startQueue(offlineQueue(saves), OFFLINE, { shuffled });
  const trackActions = useTrackActions();
  const openSongActions = (track: SavedTrack) => {
    const item = toPlayableTrack(track);
    if (item) trackActions.openItem(item, SAVED_SONGS);
  };
  const { queueSong } = useQueueActions();
  const queueSavedSong = (track: SavedTrack, place: QueuePlace) => {
    const item = toPlayableTrack(track);
    if (item) void queueSong({ item, album: SAVED_SONGS }, place);
  };
  useBackSwipeStrip();

  const renderRow = ({ item: row }: { item: OfflineRow }) => {
    switch (row.type) {
      case "header":
        return (
          <Text
            variant="caption"
            style={[styles.sectionTitle, { color: colors.subtle }]}
          >
            {row.title.toUpperCase()}
          </Text>
        );
      case "album": {
        const { save, album } = row;
        return (
          <MediaRow
            imageType="album"
            mbid={album.route.albumMbid}
            coverUrl={album.route.coverUrl || undefined}
            title={album.route.title}
            subtitle={subtitleOf(save, album.route.artistName)}
            onPress={() => router.push(savedAlbumRoute(album))}
            onLongPress={() => itemActions.openAlbum(savedAlbumTarget(album))}
          />
        );
      }
      case "playlist": {
        const { save, playlist } = row;
        return (
          <MediaRow
            imageType="album"
            coverUrl={getFlowArtworkPath(
              playlist.playlist.id,
              playlist.playlist.artworkRevision,
            )}
            title={playlist.playlist.name}
            subtitle={subtitleOf(
              save,
              `${save.total} track${save.total === 1 ? "" : "s"}`,
            )}
            onPress={() =>
              router.push({
                pathname: "/playlist/[id]",
                params: { id: playlist.id },
              })
            }
          />
        );
      }
      case "song": {
        const { save, song } = row;
        return (
          <SavedSongRow
            save={save}
            song={song}
            onPress={() => void playSongs(savedSongs, song.id)}
            onOpenActions={() => openSongActions(song.track)}
            onQueue={(place) => queueSavedSong(song.track, place)}
          />
        );
      }
    }
  };

  return (
    <>
      <FlashList
        data={rows}
        renderItem={renderRow}
        keyExtractor={rowKey}
        getItemType={(row) => row.type}
        // Saves are listed newest first, so a new one would land above the
        // row FlashList keeps in place, out of sight.
        maintainVisibleContentPosition={NO_SCROLL_ANCHOR}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          rows.length > 0 ? (
            <>
              <ListPlayRow
                title="Offline"
                onPlay={() => playEverything(false)}
                onShuffle={() => playEverything(true)}
              />
              <Text
                variant="caption"
                style={[styles.total, { color: colors.subtle }]}
              >
                {`${formatBytes(totalBytes)} on this phone`}
              </Text>
            </>
          ) : null
        }
        ListEmptyComponent={
          // Not stretched and centered: iOS adds the header's and tab bar's
          // insets on top, which left it low and scrolling.
          <View style={styles.empty}>
            <EmptyState
              icon="saveOffline"
              message="Albums, playlists and songs you save show up here, and play without a connection."
            />
          </View>
        }
      />
      <TrackActionsSheet
        target={trackActions.target}
        onClose={trackActions.close}
      />
    </>
  );
}

/** A song saved on its own: lit while the player is on it, playing or paused. */
function SavedSongRow({
  save,
  song,
  onPress,
  onOpenActions,
  onQueue,
}: {
  save: SaveStatus;
  song: SavedSong;
  onPress: () => void;
  onOpenActions: () => void;
  onQueue: (place: QueuePlace) => void;
}) {
  const { isCurrent } = useTrackPlayback(song.id);

  return (
    <SwipeToQueue rowKey={song.id} onQueue={onQueue}>
      <MediaRow
        image={<SongArtwork track={song.track} />}
        title={song.track.title}
        active={isCurrent}
        subtitle={subtitleOf(save, song.track.artist)}
        showChevron={false}
        trailing={
          <TrackMenuButton
            trackName={song.track.title}
            onPress={onOpenActions}
          />
        }
        onPress={onPress}
        onLongPress={onOpenActions}
      />
    </SwipeToQueue>
  );
}

/** Albums, then playlists, then songs, each under its heading when it has any. */
function offlineRows(saves: SaveStatus[]): {
  rows: OfflineRow[];
  savedSongs: SavedSong[];
} {
  const albums: OfflineRow[] = [];
  const playlists: OfflineRow[] = [];
  const songs: OfflineRow[] = [];
  const savedSongs: SavedSong[] = [];
  for (const save of saves) {
    const { item } = save;
    if (item.kind === "album") {
      albums.push({ type: "album", save, album: item });
    } else if (item.kind === "playlist") {
      playlists.push({ type: "playlist", save, playlist: item });
    } else {
      songs.push({ type: "song", save, song: item });
      savedSongs.push(item);
    }
  }
  const section = (title: string, sectionRows: OfflineRow[]): OfflineRow[] =>
    sectionRows.length > 0
      ? [{ type: "header", title }, ...sectionRows]
      : sectionRows;
  return {
    rows: [
      ...section("Albums", albums),
      ...section("Playlists", playlists),
      ...section("Songs", songs),
    ],
    savedSongs,
  };
}

/** An album, a playlist and a song can share an id. */
function rowKey(row: OfflineRow): string {
  switch (row.type) {
    case "header":
      return `header:${row.title}`;
    case "album":
      return `album:${row.album.id}`;
    case "playlist":
      return `playlist:${row.playlist.id}`;
    case "song":
      return `song:${row.song.id}`;
  }
}

/**
 * A song's art as the player draws it: its server cover, then the image it
 * was saved with. A song saved with neither is looked up by album, with the
 * names the lookup needs.
 */
function SongArtwork({ track }: { track: SavedTrack }) {
  if (track.coverPath || track.artwork) {
    return (
      <PlayerArtwork
        url={track.artwork}
        coverPath={track.coverPath}
        size={SONG_ART_SIZE}
        borderRadius={6}
      />
    );
  }
  return (
    <CoverArtImage
      type="album"
      mbid={track.albumMbid ?? ""}
      hints={albumCoverHints(track)}
      size={SONG_ART_SIZE}
      borderRadius={6}
    />
  );
}

/** While it saves, the row says so; once saved, it gives the size. */
function subtitleOf(save: SaveStatus, lead: string): string {
  const status = saveStatusLine(save);
  if (status) return status;
  return [lead, formatBytes(save.bytes)].filter(Boolean).join(" · ");
}

/** MediaRow's album thumbnail. */
const SONG_ART_SIZE = 56;

const styles = StyleSheet.create({
  empty: {
    paddingTop: 60,
    paddingHorizontal: 24,
  },
  total: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  sectionTitle: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
    ...Fonts.medium,
  },
});
