import { authenticatedClipUrl, buildAuthenticatedUrl } from "@/lib/api/client";
import { getFlowArtworkPath, getFlowStreamPath } from "@/lib/api/flow";
import { trackFavoriteOf, type TrackFavorite } from "@/lib/api/library";
import type { PlayQueueTrack } from "@/lib/api/play-queue";
import { audioFormatLabel } from "@/lib/player/audio-format";
import type { FlowJob } from "@/lib/types/flow";
import type { LibraryQueueTrack, Track } from "@/lib/types/library";
import type { LibrarySearchTrack } from "@/lib/types/search";

/**
 * One sound as the audio engine takes it.
 *
 * The shape matches the engine's own track type, but it is declared here so
 * that lib/player/player.ts stays the only module that imports the engine.
 */
export type PlayerClip = {
  id: string;
  title: string;
  artist: string;
  album: string;
  /** Seconds. Zero means the engine reads the real length from the stream. */
  duration: number;
  url: string;
  artwork: string | null;
};

/**
 * A queued track: a clip plus the path its URL was built from, plus the ids a
 * play event carries. The saved queue keeps the path, because the URL's
 * session token does not last. A preview clip has no path and is never
 * restored.
 *
 * The MusicBrainz ids ride on the track rather than being read from the queue
 * when a play is reported. A track finishes as the next one starts, and the
 * queue can be replaced in the same moment; the track that finished still
 * carries its own ids.
 */
export type PlayerTrack = PlayerClip & {
  streamPath: string | null;
  /** The track's cover on the server, usually its album's. Tried before `artwork`. */
  coverPath: string | null;
  trackMbid: string | null;
  artistMbid: string | null;
  albumMbid: string | null;
  favorite: TrackFavorite | null;
  /**
   * The Library song a playlist song's file is, since its stream path names
   * only the playlist's job. Absent on a Library song, whose path has these.
   */
  librarySong?: LibrarySongIds;
  /** The album page's `ref`, for a track played from a library album. */
  albumRef?: string | null;
  /** As the player names it, such as "FLAC". */
  audioFormat?: string | null;
  bitrateKbps?: number | null;
  /**
   * On the track shown while it waits for its conversion, whose format isn't
   * known until the file arrives.
   */
  converting?: true;
  /**
   * On the track shown once its conversion gave up and the player paused
   * there. A tap on play tries it again.
   */
  conversionFailed?: true;
  /**
   * On the track shown while it streams although it's saved offline, as
   * Always Play Saved Copies off does for a smaller saved copy.
   */
  savedCopyUnused?: true;
  /** A saved playlist job may only have a short remote preview. */
  isPreview?: boolean;
  recordHistory?: boolean;
  /** Queued by Autoplay after the listener's own tracks, not by the listener. */
  autoplay?: boolean;
  /**
   * Waiting in the listener's own queue, ahead of the album or playlist. Unset
   * once the track starts or is passed over.
   */
  added?: boolean;
  /** Queued by an earlier run of the app, so its file may be gone since. */
  restored?: true;
  /**
   * A second or later copy of a song in the queue: the id the engine knows
   * this copy by, such as "72#2". Absent elsewhere, where `id` serves.
   */
  queueId?: string;
};

/**
 * The id the engine and the queue know an item by, unique within the queue.
 * `id` stays the song's own, for its saved file, cache and play events.
 */
export function queueEntryId(item: { id: string; queueId?: string }): string {
  return item.queueId ?? item.id;
}

/** A Library song and the album it's in, as the server's routes take them. */
export type LibrarySongIds = {
  libraryAlbumId: string;
  libraryTrackId: string;
};

const LIBRARY_STREAM_PATH = /^\/library\/stream\/([^/?#]+)\/([^/?#]+)/;

/**
 * The Library album and track a stream path names. Null for any other stream,
 * such as a playlist job's.
 */
export function libraryIdsOf(streamPath: string | null): LibrarySongIds | null {
  const match = streamPath ? LIBRARY_STREAM_PATH.exec(streamPath) : null;
  if (!match) return null;
  return {
    libraryAlbumId: decodeURIComponent(match[1]),
    libraryTrackId: decodeURIComponent(match[2]),
  };
}

/**
 * A track's `librarySong`, from the ids the server sent with it. Empty when
 * the stream path has them already, or the Library doesn't have the file.
 */
export function librarySongField(
  streamPath: string | null,
  ids: {
    libraryAlbumId?: string | number | null;
    libraryTrackId?: string | number | null;
  },
): Pick<PlayerTrack, "librarySong"> {
  const { libraryAlbumId, libraryTrackId } = ids;
  if (!libraryAlbumId || !libraryTrackId || libraryIdsOf(streamPath)) return {};
  return {
    librarySong: {
      libraryAlbumId: String(libraryAlbumId),
      libraryTrackId: String(libraryTrackId),
    },
  };
}

/** The album a track is played from. The engine shows this on the lock screen. */
export type PlayerAlbumContext = {
  albumTitle: string;
  artistName: string;
  /** An album's `coverUrl`. Tried before `artworkUrl`. */
  coverPath: string | null;
  /** The MBID lookup's image, for a server with no cover to give. */
  artworkUrl: string | null;
  /** The engine never sees this. Play events carry it. */
  albumMbid: string | null;
  /** The engine never sees this. Tracks built from this context take it as their artist. */
  artistMbid: string | null;
  /**
   * Opens the artist's page when the artist has no MBID, as an untagged one
   * doesn't until a scan matches it.
   */
  artistId?: string | null;
  /** The album page's `ref`; a collection has none. */
  albumRef?: string | null;
  /** One of the account's playlists, which starting this queue marks as played. */
  playlistId?: string | null;
};

/**
 * A length in seconds, 0 while unknown. A file's length is read from the file
 * as it plays, but a conversion Aurral streams as it makes it has none.
 */
export function secondsOf(durationMs: number | null | undefined): number {
  return durationMs && durationMs > 0 ? durationMs / 1000 : 0;
}

/**
 * Turn a library track into a playable one. Returns null — meaning "do not
 * start playback", not an error — when the track has no streamPath (Aurral
 * cannot read a file for it) or when the session token is gone.
 */
export function toPlayerTrack(
  track: Track,
  album: PlayerAlbumContext,
): PlayerTrack | null {
  const fields = libraryTrackFields(track, album);
  if (!fields) return null;
  const url = buildAuthenticatedUrl(fields.streamPath);
  return url ? { ...fields, url } : null;
}

/**
 * toPlayerTrack without the URL, for saving a track to the phone with no
 * session in hand. Null when the track has no streamPath.
 */
export const UNKNOWN_ARTIST = "Unknown Artist";
export const UNKNOWN_ALBUM = "Unknown Album";

export function libraryTrackFields(
  track: Track,
  album: PlayerAlbumContext,
): (Omit<PlayerTrack, "url"> & { streamPath: string }) | null {
  if (!track.streamPath) return null;
  return {
    id: String(track.id),
    title: track.trackName,
    // A compilation's track names its own artist, not "Various Artists".
    artist: track.artistName || album.artistName || UNKNOWN_ARTIST,
    album: album.albumTitle || UNKNOWN_ALBUM,
    duration: secondsOf(track.durationMs),
    artwork: album.artworkUrl || null,
    streamPath: track.streamPath,
    coverPath: album.coverPath || null,
    trackMbid: track.mbid || null,
    artistMbid: album.artistMbid,
    albumMbid: album.albumMbid,
    favorite: track.identityKey
      ? { kind: "song", key: track.identityKey }
      : null,
    albumRef: album.albumRef ?? null,
    audioFormat: audioFormatLabel(track.quality, track.streamFormat),
    bitrateKbps: track.bitrateKbps ?? null,
  };
}

/**
 * A track Aurral sent ready for the queue; `artworkUrl` stands in for a server
 * cover that won't load. Null when the session token is gone.
 */
export function queueTrackToPlayerTrack(
  track: LibraryQueueTrack | PlayQueueTrack,
  artworkUrl: string | null,
): PlayerTrack | null {
  const url = buildAuthenticatedUrl(track.streamPath);
  if (!url) return null;

  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: secondsOf(track.durationMs),
    url,
    artwork: artworkUrl,
    streamPath: track.streamPath,
    coverPath: track.artworkUrl,
    trackMbid: track.trackMbid,
    artistMbid: track.artistMbid,
    albumMbid: track.albumMbid,
    // The favorites API needs the track's identity key, which this shape
    // doesn't carry.
    favorite: null,
    ...librarySongField(track.streamPath, track),
    // A playlist job in the server's play queue has no Library album.
    albumRef:
      track.libraryAlbumId == null ? null : String(track.libraryAlbumId),
    audioFormat: audioFormatLabel(track.quality, track.streamFormat),
  };
}

/**
 * Tracks Aurral sent ready for the queue, such as an artist's or a radio
 * station's, with no stand-in covers. Any that can't play now are left out.
 */
export function queueTracksToPlayerTracks(
  tracks: readonly LibraryQueueTrack[],
): PlayerTrack[] {
  return tracks
    .map((track) => queueTrackToPlayerTrack(track, null))
    .filter((item): item is PlayerTrack => item !== null);
}

/**
 * A song's thirty-second clip as a queue item. It's a preview with no stream
 * path, so no play of it is reported. Null for a song with no clip, or for a
 * clip on the server while signed out.
 */
export function clipPlayerTrack(
  clipPath: string | null | undefined,
  song: Omit<PlayerClip, "duration" | "url"> & { artistMbid?: string | null },
): PlayerTrack | null {
  const url = clipPath ? authenticatedClipUrl(clipPath) : null;
  if (!url) return null;
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    album: song.album,
    duration: 0,
    url,
    artwork: song.artwork,
    streamPath: null,
    coverPath: null,
    trackMbid: null,
    artistMbid: song.artistMbid ?? null,
    albumMbid: null,
    favorite: null,
    isPreview: true,
  };
}

/** A Library song found by search, which plays as its album's track. */
export function searchTrackContext(
  track: LibrarySearchTrack,
  artworkUrl: string | null,
): PlayerAlbumContext {
  return {
    albumTitle: track.albumTitle ?? "",
    artistName: track.artistName,
    coverPath: track.coverUrl,
    artworkUrl,
    albumMbid: track.albumMbid,
    artistMbid: track.artistMbid,
    albumRef: track.libraryAlbumId,
  };
}

/**
 * A Library song found by search. Null when Aurral has no file for it or the
 * session token is gone.
 */
export function searchTrackToPlayerTrack(
  track: LibrarySearchTrack,
  album: PlayerAlbumContext,
): PlayerTrack | null {
  const url = track.streamPath ? buildAuthenticatedUrl(track.streamPath) : null;
  if (!url) return null;

  return {
    id: track.id,
    title: track.title,
    artist: album.artistName || UNKNOWN_ARTIST,
    album: album.albumTitle || UNKNOWN_ALBUM,
    duration: secondsOf(track.durationMs),
    url,
    artwork: album.artworkUrl,
    streamPath: track.streamPath,
    coverPath: album.coverPath,
    trackMbid: track.trackMbid,
    artistMbid: album.artistMbid,
    albumMbid: album.albumMbid,
    // Search sends no identity key. Now Playing and the track sheet read it
    // from the song's album.
    favorite: null,
    albumRef: album.albumRef,
  };
}

export function queueTrackContext(
  track: LibraryQueueTrack,
  artworkUrl: string | null,
): PlayerAlbumContext {
  return {
    albumTitle: track.album,
    artistName: track.artist,
    coverPath: track.artworkUrl,
    artworkUrl,
    albumMbid: track.albumMbid,
    artistMbid: track.artistMbid,
    artistId:
      track.libraryArtistId == null ? null : String(track.libraryArtistId),
    albumRef: String(track.libraryAlbumId),
  };
}

/**
 * The queue an artist's Play or Shuffle starts, named for the artist. Each
 * song keeps its own album.
 */
export function artistPlayerContext(
  name: string,
  mbid: string | null | undefined,
): PlayerAlbumContext {
  return {
    albumTitle: name,
    artistName: name,
    coverPath: null,
    artworkUrl: null,
    albumMbid: null,
    artistMbid: mbid ?? null,
  };
}

export type PlaybackCollection = {
  kind: "flow" | "shared";
  id: string;
  name: string;
  artworkRevision?: number;
  recordHistory?: boolean;
};

/**
 * A saved job has no file yet: its stream path redirects to a 30-second Deezer
 * preview.
 */
export function isPlayableJob(job: FlowJob) {
  return job.status === "done" || job.status === "saved";
}

/**
 * The jobs a collection's queue holds. It skips a song Aurral hasn't
 * downloaded, which could only play as a preview, unless it's `startId`, the
 * one tapped. A flow with nothing downloaded plays its previews: they're how
 * its picks are heard before they're downloaded.
 */
export function queueableJobs(
  jobs: readonly FlowJob[],
  { kind }: Pick<PlaybackCollection, "kind">,
  startId?: string,
): FlowJob[] {
  const playsPreviews =
    kind === "flow" && !jobs.some((job) => job.status === "done");
  return jobs.filter(
    (job) =>
      isPlayableJob(job) &&
      (job.status === "done" || playsPreviews || job.id === startId),
  );
}

/**
 * The collection's cover stays off the track: it names the collection, not the
 * song. `albumCover` is the image if it's known yet.
 */
export function jobToPlayerTrack(
  job: FlowJob,
  collection: PlaybackCollection,
  albumCover: string | null = null,
): PlayerTrack | null {
  if (!isPlayableJob(job)) return null;

  const streamPath = getFlowStreamPath(job.id);
  const url = buildAuthenticatedUrl(streamPath);
  if (!url) return null;

  return {
    id: job.id,
    title: job.trackName,
    artist: job.artistName,
    // Empty rather than the collection's name, which a play event would then
    // report as the album.
    album: job.albumName ?? "",
    duration: secondsOf(job.durationMs),
    url,
    artwork: albumCover,
    streamPath,
    coverPath: job.artworkUrl ?? null,
    trackMbid: job.trackMbid,
    artistMbid: job.artistMbid,
    albumMbid: job.albumMbid,
    // Not built from the job id: a song the playlist found in the Library
    // has no job behind its id, and the server refuses it.
    favorite: trackFavoriteOf(job.favoriteId),
    ...librarySongField(streamPath, job),
    audioFormat: audioFormatLabel(job.qualityFormat, job.streamFormat),
    bitrateKbps: job.qualityBitrateKbps ?? null,
    ...(job.status === "saved" ? { isPreview: true } : {}),
    recordHistory: job.status === "saved" ? false : collection.recordHistory,
  };
}

export function collectionPlayerContext(
  collection: PlaybackCollection,
): PlayerAlbumContext {
  return {
    albumTitle: collection.name,
    artistName: "",
    coverPath: getFlowArtworkPath(collection.id, collection.artworkRevision),
    artworkUrl: null,
    albumMbid: null,
    artistMbid: null,
    playlistId: collection.kind === "shared" ? collection.id : null,
  };
}
