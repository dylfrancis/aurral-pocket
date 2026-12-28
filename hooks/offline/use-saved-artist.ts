import { useCallback, useMemo } from "react";
import type { ArtistSong } from "@/components/artist/ArtistSongRow";
import { useTrackActions } from "@/components/library/TrackActionsSheet";
import {
  useQueueActions,
  type QueuePlace,
} from "@/hooks/library/use-queue-actions";
import { useQueuePlayback } from "@/hooks/library/use-top-tracks-playback";
import { useStartQueue } from "@/hooks/player/use-start-queue";
import { isValidMbid } from "@/lib/blocklist";
import { savedMusicBy, type SavedArtistSong } from "@/lib/offline/saved-artist";
import { useSavedItems, useSavedTrackIds } from "@/lib/offline/saved-library";
import { artistPlayerContext, type PlayerTrack } from "@/lib/player/track-item";
import type { SongArtistLink } from "@/lib/song-links";

/**
 * An artist's music saved on the phone, and playing it. Render a
 * TrackActionsSheet with `actions`.
 */
export function useSavedArtist({ mbid, name: linkName }: SongArtistLink) {
  const saves = useSavedItems();
  const savedIds = useSavedTrackIds();
  const { name, albums, songs, queue } = useMemo(
    () =>
      savedMusicBy(
        { mbid, name: linkName },
        saves.map(({ item }) => item),
        savedIds,
      ),
    [mbid, linkName, saves, savedIds],
  );

  const context = useMemo(
    () => artistPlayerContext(name, isValidMbid(mbid) ? mbid : null, mbid),
    [name, mbid],
  );
  const startQueue = useStartQueue();
  const playAll = useCallback(
    (shuffled: boolean) =>
      void startQueue(playerTracks(queue), context, { shuffled }),
    [startQueue, queue, context],
  );

  const itemIds = useMemo(() => songs.map((song) => song.id), [songs]);
  const songItems = useCallback(() => playerTracks(songs), [songs]);
  const { playFrom } = useQueuePlayback(itemIds, songItems, context);

  // Every song here is the artist's.
  const actions = useTrackActions({ showArtist: false });
  const { openItem } = actions;
  const openActions = useCallback(
    (index: number) => {
      const item = songs[index]?.toPlayerTrack();
      if (item) openItem(item, context);
    },
    [songs, openItem, context],
  );
  const { queueSong } = useQueueActions();
  const queueAt = useCallback(
    (index: number, place: QueuePlace) => {
      const item = songs[index]?.toPlayerTrack();
      if (item) void queueSong({ item, album: context }, place);
    },
    [songs, queueSong, context],
  );

  return {
    name,
    albums,
    songs: useMemo(() => songs.map(songRow), [songs]),
    itemIds,
    playFrom,
    openActions,
    queueAt,
    actions,
    playAll,
  };
}

function playerTracks(songs: readonly SavedArtistSong[]): PlayerTrack[] {
  return songs
    .map((song) => song.toPlayerTrack())
    .filter((item): item is PlayerTrack => item !== null);
}

function songRow(song: SavedArtistSong): ArtistSong {
  return {
    key: song.id,
    audio: song.audio,
    title: song.title,
    album: song.album,
    coverUrl: song.coverUrl,
    albumMbid: song.albumMbid ?? "",
    previewOf: null,
    libraryRequest: null,
    queueable: true,
  };
}
