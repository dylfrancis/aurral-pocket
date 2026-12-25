import { useCallback, useMemo } from "react";
import * as Haptics from "expo-haptics";
import {
  useTrackActions,
  type TrackSheetExtras,
} from "@/components/library/TrackActionsSheet";
import type { TrackMenuAction } from "@/components/player/track-menu-types";
import { useEditorialTrackLinks } from "@/hooks/discover/use-editorial-playlists";
import {
  useQueueActions,
  type QueuePlace,
} from "@/hooks/library/use-queue-actions";
import {
  useStartQueue,
  type StartQueueOptions,
} from "@/hooks/player/use-start-queue";
import {
  editorialPlayerId,
  editorialQueue,
  editorialRowItem,
  type EditorialTrackItem,
} from "@/lib/discover/editorial-queue";
import { editorialTrackRequest } from "@/lib/library-downloads";
import { togglePlayback, useCurrentTrack } from "@/lib/player/player";
import { isSongOf, type PlayerAlbumContext } from "@/lib/player/track-item";
import { songPageLinks, type SongPageLinks } from "@/lib/song-links";

/**
 * Plays a chart's or a playlist's rows as one queue, from its Play and Shuffle
 * or from any row. The row already playing pauses instead.
 */
export function useEditorialPlayback(
  rows: readonly EditorialTrackItem[],
  context: PlayerAlbumContext,
) {
  const startQueue = useStartQueue();
  const current = useCurrentTrack();

  const play = useCallback(
    (options: StartQueueOptions) => {
      // Built at the tap: each URL carries the session token.
      void startQueue(editorialQueue(rows), context, options);
    },
    [rows, context, startQueue],
  );
  const playRow = useCallback(
    (row: EditorialTrackItem) => {
      void Haptics.selectionAsync();
      const startId = editorialPlayerId(row);
      if (isSongOf(current, startId)) void togglePlayback();
      else play({ startId });
    },
    [current, play],
  );

  return { play, playRow };
}

export function useRowLinks(active = true) {
  const { lookupRowId, openArtist, openAlbum } = useEditorialTrackLinks(active);

  const openRowArtist = useCallback(
    ({ id, track }: EditorialTrackItem) => void openArtist(id, track),
    [openArtist],
  );
  const openRowAlbum = useCallback(
    ({ id, track }: EditorialTrackItem) => void openAlbum(id, track),
    [openAlbum],
  );

  return useMemo(
    () => ({ lookupRowId, openRowArtist, openRowAlbum, openAlbum }),
    [lookupRowId, openRowArtist, openRowAlbum, openAlbum],
  );
}

type RowLinks = Pick<
  ReturnType<typeof useRowLinks>,
  "openRowAlbum" | "openRowArtist"
>;

/**
 * Go to Album and Go to Artist for a row's sheet where `links` lacks them,
 * since the song has no MusicBrainz ids. They look the pages up by name.
 */
export function pageLookups(
  row: EditorialTrackItem,
  links: SongPageLinks,
  { openRowAlbum, openRowArtist }: RowLinks,
): TrackSheetExtras | undefined {
  const actions: TrackMenuAction[] = [
    ...(!links.album && row.track.albumName
      ? [{ id: "album" as const, title: "Go to Album" }]
      : []),
    ...(!links.artist
      ? [{ id: "artist" as const, title: "Go to Artist" }]
      : []),
  ];
  if (actions.length === 0) return undefined;
  return {
    actions,
    onAction: (id) => (id === "album" ? openRowAlbum(row) : openRowArtist(row)),
  };
}

/**
 * A chart song's sheet and swipe, with Add to Library for a song the Library
 * doesn't have. Render a TrackActionsSheet with `actions`.
 */
export function useChartRowActions(
  context: PlayerAlbumContext,
  { openRowAlbum, openRowArtist }: RowLinks,
) {
  const actions = useTrackActions();
  const { openItem } = actions;
  const { queueSong } = useQueueActions();
  const openRowActions = useCallback(
    (row: EditorialTrackItem) => {
      const { track } = row;
      const { owned } = track;
      const item = editorialRowItem(row);
      const links =
        owned && item
          ? songPageLinks(item, context)
          : { album: null, artist: null };
      openItem(item, context, {
        title: track.trackName,
        libraryRequest: owned
          ? undefined
          : { request: editorialTrackRequest(track) },
        links,
        extras: pageLookups(row, links, { openRowAlbum, openRowArtist }),
      });
    },
    [openItem, context, openRowAlbum, openRowArtist],
  );
  const queueRow = useCallback(
    (row: EditorialTrackItem, place: QueuePlace) => {
      const item = editorialRowItem(row);
      if (item) void queueSong({ item, album: context }, place);
    },
    [queueSong, context],
  );
  return { openRowActions, queueRow, actions };
}
