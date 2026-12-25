import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTrackActions } from "@/components/library/TrackActionsSheet";
import { playOrExplain } from "@/hooks/library/use-play-track";
import {
  useQueueActions,
  type QueuePlace,
} from "@/hooks/library/use-queue-actions";
import { cachedAlbumCover } from "@/hooks/player/queue-covers";
import {
  playQueueFrom,
  togglePlayback,
  useCurrentTrack,
} from "@/lib/player/player";
import {
  isSongOf,
  searchTrackContext,
  searchTrackToPlayerTrack,
} from "@/lib/player/track-item";
import { catalogSongRequest } from "@/lib/library-downloads";
import {
  catalogSongPreviewId,
  catalogSongContext,
  catalogSongItem,
} from "@/lib/search-results";
import type { CatalogSong, LibrarySearchTrack } from "@/lib/types/search";

/**
 * A song in search results plays on its own, as on the web, and Autoplay
 * carries on after it. A catalog song plays and queues as its preview.
 */
export function useSearchSongActions() {
  const queryClient = useQueryClient();
  const { target, openItem, close } = useTrackActions();

  // Built at the tap: the URL carries the session token.
  const playerItem = useCallback(
    (track: LibrarySearchTrack) => {
      const album = searchTrackContext(
        track,
        cachedAlbumCover(queryClient, track.albumMbid),
      );
      return { item: searchTrackToPlayerTrack(track, album), album };
    },
    [queryClient],
  );

  const play = useCallback(
    (track: LibrarySearchTrack) =>
      playOrExplain(async () => {
        const { item, album } = playerItem(track);
        return item !== null && playQueueFrom([item], item.id, album);
      }),
    [playerItem],
  );

  const current = useCurrentTrack();
  const playCatalog = useCallback(
    (song: CatalogSong) => {
      // The song already playing pauses or resumes instead.
      if (isSongOf(current, catalogSongPreviewId(song))) {
        void togglePlayback();
        return;
      }
      void playOrExplain(async () => {
        const item = catalogSongItem(song);
        return (
          item !== null &&
          playQueueFrom([item], item.id, catalogSongContext(song))
        );
      });
    },
    [current],
  );

  const openActions = useCallback(
    (track: LibrarySearchTrack) => {
      const { item, album } = playerItem(track);
      openItem(item, album, { title: track.title });
    },
    [playerItem, openItem],
  );

  const openCatalogActions = useCallback(
    (song: CatalogSong) =>
      // Built at the tap: the URL carries the session token.
      openItem(catalogSongItem(song), catalogSongContext(song), {
        title: song.title,
        libraryRequest: { request: catalogSongRequest(song) },
      }),
    [openItem],
  );

  const { queueSong } = useQueueActions();
  const queue = useCallback(
    (track: LibrarySearchTrack, place: QueuePlace) => {
      const { item, album } = playerItem(track);
      if (item) void queueSong({ item, album }, place);
    },
    [playerItem, queueSong],
  );
  const queueCatalog = useCallback(
    (song: CatalogSong, place: QueuePlace) => {
      const item = catalogSongItem(song);
      if (item)
        void queueSong({ item, album: catalogSongContext(song) }, place);
    },
    [queueSong],
  );

  return {
    play,
    playCatalog,
    openActions,
    openCatalogActions,
    queue,
    queueCatalog,
    actionsTarget: target,
    closeActions: close,
  };
}
