import {
  clipPlayerTrack,
  queueTrackToPlayerTrack,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { SongPageLinks } from "@/lib/song-links";
import type {
  FlowJob,
  PlaylistRecommendation,
  SharedPlaylistTrack,
} from "@/lib/types/flow";

/** How many suggestions show at a time, of the 30 the server sends. */
export const SHOWN_RECOMMENDATIONS = 10;

/** A suggestion as a row, under its song's id. */
export type RecommendationRow = { id: string; track: PlaylistRecommendation };

/** What a playlist's suggestions' ids, and so their clips' ids, begin with. */
export function recommendationIdPrefix(playlistId: string) {
  return `recommended-${playlistId}-`;
}

/**
 * A suggestion's id, from the song, so a clip queued from one set still names
 * its own song in the next.
 */
export function recommendationId(
  playlistId: string,
  track: PlaylistRecommendation,
) {
  return `${recommendationIdPrefix(playlistId)}${encodeURIComponent(songKey(track))}`;
}

/** Matches a suggestion to a playlist song by name, as the web does. */
export function songKey(song: { artistName: string; trackName: string }) {
  return `${song.artistName.trim().toLowerCase()}\u0001${song.trackName.trim().toLowerCase()}`;
}

/**
 * The rows shown from `offset`. A window that runs past the end goes on from
 * the start, so it stays full once songs have been added from the set.
 */
export function shownRecommendations<T>(rows: T[], offset: number): T[] {
  if (rows.length <= SHOWN_RECOMMENDATIONS) return rows;
  const start = offset % rows.length;
  const window = rows.slice(start, start + SHOWN_RECOMMENDATIONS);
  return window.length === SHOWN_RECOMMENDATIONS
    ? window
    : [...window, ...rows.slice(0, SHOWN_RECOMMENDATIONS - window.length)];
}

/**
 * What a row plays and queues: the Library's song when it has one, or else
 * the song's clip. Null for a song with neither.
 */
export function recommendationItem({
  id,
  track,
}: RecommendationRow): PlayerTrack | null {
  if (track.owned)
    return queueTrackToPlayerTrack(track.owned, track.artworkUrl);
  return clipPlayerTrack(track.preview_url, {
    id,
    title: track.trackName,
    artist: track.artistName,
    album: track.albumName ?? "",
    artwork: track.artworkUrl,
    artistMbid: track.artistMbid,
  });
}

/** The song as the playlist add sends it. */
export function recommendationPlaylistTrack(
  track: PlaylistRecommendation,
): SharedPlaylistTrack {
  return {
    artistName: track.artistName,
    trackName: track.trackName,
    albumName: track.albumName,
    artistMbid: track.owned?.artistMbid ?? track.artistMbid,
    albumMbid: track.owned?.albumMbid ?? track.albumMbid,
    trackMbid: track.owned?.trackMbid ?? track.trackMbid,
    durationMs: track.durationMs,
  };
}

/**
 * The playlist row a suggestion becomes, shown before the server has run the
 * add. Queued, as a new add is, so it doesn't play yet.
 */
export function recommendationPendingJob(
  playlistId: string,
  track: PlaylistRecommendation,
): FlowJob {
  const song = recommendationPlaylistTrack(track);
  return {
    id: `adding-${encodeURIComponent(songKey(track))}`,
    playlistType: playlistId,
    artistName: song.artistName,
    trackName: song.trackName,
    albumName: song.albumName ?? null,
    artistMbid: song.artistMbid ?? null,
    albumMbid: song.albumMbid ?? null,
    trackMbid: song.trackMbid ?? null,
    artworkUrl: track.owned?.artworkUrl ?? track.artworkUrl,
    durationMs: track.durationMs,
    status: "pending",
    libraryOwned: false,
  };
}

/** A clip's album and artist pages, from the MBIDs the suggestion carries. */
export function recommendationLinks(
  track: PlaylistRecommendation,
): SongPageLinks {
  return {
    album: track.albumMbid
      ? {
          ref: null,
          mbid: track.albumMbid,
          title: track.albumName ?? "",
          artistName: track.artistName,
          artistMbid: track.artistMbid,
          coverUrl: null,
        }
      : null,
    artist: track.artistMbid
      ? { mbid: track.artistMbid, name: track.artistName }
      : null,
  };
}
