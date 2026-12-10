import type { QueryClient } from "@tanstack/react-query";
import { cachedAlbumCover } from "@/hooks/player/queue-covers";
import { albumRouteParams } from "@/lib/library-read";
import {
  toPlayerTrack,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { AlbumTrack } from "@/lib/types/library";

/** A track's own credit, or else its album's artist. */
export function albumTrackArtist(track: AlbumTrack): string {
  return track.artistName || track.album?.artistName || "";
}

/**
 * The album a track from a list of many albums plays as. Built at tap time,
 * because the artwork fallback is whatever the row's thumbnail lookup found.
 * The list sends no lookups of its own.
 */
export function albumTrackContext(
  track: AlbumTrack,
  queryClient: QueryClient,
): PlayerAlbumContext {
  const albumMbid = track.album?.mbid || null;
  return {
    albumTitle: track.album?.albumName ?? "",
    artistName: albumTrackArtist(track),
    coverPath: track.album?.coverUrl ?? null,
    artworkUrl: cachedAlbumCover(queryClient, albumMbid),
    albumMbid,
    artistMbid: track.album?.artistMbid ?? null,
    artistId: track.album?.artistId || null,
    albumRef: track.album ? albumRouteParams(track.album).ref : null,
  };
}

/**
 * Songs from many albums as queue items, each under its own album. Songs that
 * can't play are left out. Build them when the queue starts, as each URL
 * carries the session token.
 */
export function songsToPlayerTracks(
  songs: readonly AlbumTrack[],
  queryClient: QueryClient,
): PlayerTrack[] {
  return songs
    .map((song) => toPlayerTrack(song, albumTrackContext(song, queryClient)))
    .filter((item): item is PlayerTrack => item !== null);
}
