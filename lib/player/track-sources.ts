import { TrackPlayer, type TrackItem } from "react-native-nitro-player";
import { IS_IOS } from "@/constants/platform";
import {
  authenticatedImageUrl,
  buildAuthenticatedUrl,
  customHeadersFor,
} from "@/lib/api/client";
import { serverListsFeature } from "@/lib/server-health";
import {
  conversionOfUrl,
  conversionStreamUrl,
  flacCopyUrl,
  mp4CopyUrl,
} from "@/lib/api/transcoding";
import {
  cachedFilePath,
  cachedTranscode,
  sessionRefused,
  setPrefetchWindow,
  type PrefetchTrack,
} from "@/lib/offline/audio-cache";
import { isMetered, isOffline } from "@/lib/offline/network";
import {
  isSavedFilePath,
  savedCopyQuality,
  savedFilePath,
  savedTranscode,
} from "@/lib/offline/saved-library";
import { castConversion } from "@/lib/player/cast";
import { getPlaybackSettings } from "@/lib/player/playback-settings";
import { notePlayer } from "@/lib/player/player-log";
import {
  entryIdOf,
  entryIndex,
  inTurn,
  player,
} from "@/lib/player/player-state";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";
import {
  DEFAULT_TRANSCODING,
  TRANSCODE_OUTPUT,
  needsFlacCopy,
  transcodeForSource,
  transcodeKey,
  type TranscodingSettings,
} from "@/lib/player/transcoding";

/**
 * Where each queued track plays from: its saved or fetched file, its stream,
 * or its conversion's stream. The engine gets the track with that source, and
 * the player shows it in the format it plays in.
 */

let queueTranscoding: TranscodingSettings = DEFAULT_TRANSCODING;
let queueMetered = false;
/**
 * Whether originals stream as Aurral's MP4 copies, read with the rest so a
 * queue's URLs never change under the engine.
 */
let queueStreamsMp4 = false;

export function readQueueQuality() {
  queueTranscoding = getPlaybackSettings().transcoding;
  queueMetered = isMetered();
  queueStreamsMp4 = IS_IOS && serverListsFeature("streamMp4");
}

/** A track saved offline or fetched ahead plays from its file. */
function localFilePath(item: PlayerTrack): string | null {
  const profile = transcodeFor(item);
  return savedCopyOf(item, profile) ?? cachedFilePath(item.id, profile);
}

/**
 * The saved file a track plays from, or null when it streams instead, as for
 * a smaller copy with Always Play Saved Copies off.
 */
function savedCopyOf(
  item: PlayerTrack,
  profile: PrefetchTrack["transcode"],
): string | null {
  const path = savedFilePath(item.id);
  if (!path || isOffline()) return path;
  const copyQuality = savedTranscode(item.id);
  if (!copyQuality) return profile?.required ? null : path;
  return queueTranscoding.playSavedCopies ||
    (profile !== undefined && profile.kbps <= copyQuality.kbps)
    ? path
    : null;
}

/**
 * A track's source for the engine: its file, or none yet when the profile
 * asks for a conversion, which the engine asks for when it plays the track,
 * or its stream. Offline too, the original never stands in for a conversion.
 */
export function toEngineTrack(item: PlayerTrack): TrackItem {
  const local = localFilePath(item);
  return engineTrackWithUrl(
    item,
    local ?? (transcodeFor(item) ? "" : streamUrlOf(item)),
  );
}

/** What the engine streams when no file on the phone has the track. */
function streamUrlOf(item: PlayerTrack): string {
  if (!item.streamPath || item.isPreview) return item.url;
  if (needsFlacCopy(item.audioFormat)) {
    return flacCopyUrl(item.streamPath) ?? item.url;
  }
  return (queueStreamsMp4 && mp4CopyUrl(item.streamPath)) || item.url;
}

function transcodeFor(item: PlayerTrack): PrefetchTrack["transcode"] {
  if (!item.streamPath || item.isPreview) return undefined;
  return transcodeForSource(queueTranscoding, queueMetered, item);
}

/** The track streaming its conversion, or null when it can't stream one now. */
function conversionStreamOf(item: PlayerTrack): TrackItem | null {
  const transcode = transcodeFor(item);
  if (
    !item.streamPath ||
    !transcode ||
    isOffline() ||
    sessionRefused() ||
    localFilePath(item)
  ) {
    return null;
  }
  const url = conversionStreamUrl(item.streamPath, transcode);
  return url ? engineTrackWithUrl(item, url) : null;
}

/** A source that's ready, or a try at one. */
export type ConversionStep<T> =
  { ready: T } | { attempt: () => Promise<T | null> };

/**
 * A track's file, its stream, or its conversion's stream. Offline or without
 * a session the conversion waits: the original would ignore the profile.
 */
export function sourceOf(item: PlayerTrack): ConversionStep<TrackItem> {
  const local = localFilePath(item);
  if (local) return { ready: engineTrackWithUrl(item, local) };
  if (!item.streamPath || !transcodeFor(item)) {
    return {
      ready: engineTrackWithUrl(item, streamUrlOf(withCurrentToken(item))),
    };
  }
  const stream = conversionStreamOf(item);
  return stream ? { ready: stream } : { attempt: () => Promise.resolve(null) };
}

/**
 * The first track of a queue being built. One whose conversion waits, as
 * offline, asks for its source once the queue loads.
 */
export function startingEngineTrack(item: PlayerTrack): TrackItem {
  const source = sourceOf(item);
  const starting = "ready" in source ? source.ready : toEngineTrack(item);
  player.streamed = conversionOfUrl(starting.url)
    ? { entryId: starting.id, url: starting.url }
    : null;
  return starting;
}

/** Whether a play or seek has to wait for the phone's source of a track. */
export function waitsForSource(item: PlayerTrack): boolean {
  return !player.casting && heldEngineTrack(item).url === "";
}

/**
 * What the engine holds for a queued track, for an update that leaves its
 * source as it is: the track playing can stream its conversion.
 */
export function heldEngineTrack(item: PlayerTrack): TrackItem {
  return player.streamed?.entryId === queueEntryId(item)
    ? engineTrackWithUrl(item, player.streamed.url)
    : toEngineTrack(item);
}

/**
 * The engine fetches the lock screen's image with no session header, so the
 * cover needs a token in its URL. It is added here, on the way out, so the
 * queue and its saved copy never hold a token for artwork.
 */
export function engineArtwork(item: PlayerTrack): string | null {
  return authenticatedImageUrl(item.coverPath) ?? item.artwork;
}

export function engineTrackWithUrl(item: PlayerTrack, url: string): TrackItem {
  const artwork = engineArtwork(item);
  // Worked out per URL, so a Deezer clip, a cover or a file gets no custom
  // headers.
  const headers = customHeadersFor(url);
  const artworkHeaders = artwork ? customHeadersFor(artwork) : {};
  const hasHeaders =
    Object.keys(headers).length > 0 || Object.keys(artworkHeaders).length > 0;
  // A conversion streams as Aurral makes it, with no byte ranges, so the
  // engine seeks past what has arrived by asking for it from there.
  const seeksByTimeOffset = conversionOfUrl(url) !== undefined;
  return {
    id: queueEntryId(item),
    title: item.title,
    artist: item.artist,
    album: item.album,
    duration: item.duration,
    url,
    artwork,
    ...(url === "" || hasHeaders || seeksByTimeOffset
      ? {
          extraPayload: {
            headers,
            artworkHeaders,
            ...(url === "" ? { pocketDeferredUrl: true } : {}),
            ...(seeksByTimeOffset ? { pocketSeeksByTimeOffset: true } : {}),
          },
        }
      : {}),
  };
}

/**
 * Name the tracks to fetch ahead: the next ones in the queue as it stands, not
 * the one playing. Repeat all wraps around to the top. A preview clip has
 * nothing to fetch.
 */
export function updatePrefetchWindow(): void {
  const current = player.queueAlbumContext ? player.displayedTrack : null;
  const index = entryIndex(entryIdOf(current));
  const ahead = Math.min(
    getPlaybackSettings().prefetchAhead,
    player.queueOrder.length - 1,
  );
  const upcoming: PlayerTrack[] = [];
  for (let step = 1; index >= 0 && step <= ahead; step++) {
    const at = index + step;
    if (at >= player.queueOrder.length && player.repeatMode !== "all") break;
    upcoming.push(player.queueOrder[at % player.queueOrder.length]);
  }
  // Not while paused, while a stream is still buffering its start, or for a
  // Cast device, which fetches its own.
  setPrefetchWindow(
    upcoming.flatMap((item) => toPrefetchTrack(item) ?? []),
    current?.id ?? null,
    player.playbackState === "playing" && !player.casting,
  );
}

/** Progress comes once a second, and the song's length is Aurral's. */
const SONG_END_SLACK_S = 2;

/**
 * Seconds of the playing song's stream that have arrived and not played.
 * Infinity once the rest has arrived, which the engine can't tell for a conversion.
 */
export async function playingStreamAhead(): Promise<number> {
  const ahead = await TrackPlayer.getBufferedAhead();
  const progress = player.lastProgress;
  if (!progress || progress.duration <= 0) return ahead;
  const left = progress.duration - progress.position;
  return ahead >= left - SONG_END_SLACK_S ? Infinity : ahead;
}

/** A track that plays its saved copy needs no fetch, and a clip has no file. */
function toPrefetchTrack(item: PlayerTrack): PrefetchTrack | null {
  const transcode = transcodeFor(item);
  if (!item.streamPath || savedCopyOf(item, transcode) !== null) return null;
  return {
    id: item.id,
    streamPath: item.streamPath,
    audioFormat: item.audioFormat,
    transcode,
  };
}

/** Returns the same object when the URL already holds the current token. */
export function withCurrentToken(item: PlayerTrack): PlayerTrack {
  const url = item.streamPath ? buildAuthenticatedUrl(item.streamPath) : null;
  return url && url !== item.url ? { ...item, url } : item;
}

/**
 * A queued track as it plays from `engineUrl`, or from its file without one:
 * a converted file or stream shows its own format, a saved copy that of the
 * file it was made from, and a track still waiting for its conversion is
 * marked so, rather than show the original's.
 */
export function shownTrack(queued: PlayerTrack, engineUrl = ""): PlayerTrack {
  if (player.casting) {
    const conversion = castConversion(queued);
    return conversion
      ? {
          ...queued,
          audioFormat: TRANSCODE_OUTPUT[conversion.format].label,
          bitrateKbps: conversion.kbps,
        }
      : queued;
  }
  const url = engineUrl || localFilePath(queued);
  const saved = url ? savedCopyQuality(queued.id, url) : undefined;
  const converted = url
    ? (cachedTranscode(queued.id, url) ?? conversionOfUrl(url))
    : undefined;
  // Online, Always Play Saved Copies off can pass a saved copy over. One
  // the engine already has stays named until the track ends.
  const shown =
    savedFilePath(queued.id) !== null &&
    savedCopyOf(queued, transcodeFor(queued)) === null &&
    !(url && isSavedFilePath(queued.id, url))
      ? { ...queued, savedCopyUnused: true as const }
      : queued;
  if (saved) {
    // A save from a read that had no bitrate takes the queue's, for the same
    // format.
    const bitrateKbps =
      saved.bitrateKbps ??
      (saved.audioFormat === queued.audioFormat ? queued.bitrateKbps : null);
    return { ...shown, ...saved, bitrateKbps };
  }
  if (converted) {
    return {
      ...shown,
      audioFormat: TRANSCODE_OUTPUT[converted.format].label,
      bitrateKbps: converted.kbps,
    };
  }
  if (url || !transcodeFor(queued)) return shown;
  return player.skippedForConversion.has(
    `${player.currentPlaylistId}:${queueEntryId(queued)}`,
  )
    ? { ...queued, conversionFailed: true }
    : { ...queued, converting: true };
}

/**
 * The queue's own item for an engine track, so listeners get back exactly
 * what the facade queued. Falls back to normalizing the engine's shape for
 * items the facade did not queue (a preview clip mid-transition).
 */
export function asPlayerTrack(engineTrack: TrackItem): PlayerTrack {
  const queued = player.queueOrder[entryIndex(engineTrack.id)];
  if (queued) return shownTrack(queued, engineTrack.url);
  return {
    id: engineTrack.id,
    title: engineTrack.title,
    artist: engineTrack.artist,
    album: engineTrack.album,
    duration: engineTrack.duration,
    url: engineTrack.url,
    artwork: engineTrack.artwork ?? null,
    streamPath: null,
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
  };
}

/**
 * A track saved after its queue was built still streams. When the connection
 * goes, the queue's saved tracks move to their files. The engine keeps the
 * one it's playing as it is, and loads the rest from the new URLs.
 */
export function switchToLocalFiles(): void {
  void inTurn(async () => {
    if (!player.currentPlaylistId) return;
    const local = player.queueOrder.filter(
      (item) =>
        queueEntryId(item) !== entryIdOf(player.displayedTrack) &&
        localFilePath(item) !== null,
    );
    if (local.length === 0) return;
    await TrackPlayer.updateTracks(local.map(toEngineTrack));
  });
}

/**
 * A queued track whose file was just fetched plays from it, and one whose file
 * was evicted or cleared goes back to its stream. The engine keeps the track
 * it's playing as it is.
 */
export function followCachedFiles(trackIds: string[]): void {
  const changed = new Set(trackIds);
  void inTurn(async () => {
    if (!player.currentPlaylistId || !player.queueAlbumContext) return;
    const items = player.queueOrder.filter(
      (item) =>
        changed.has(item.id) &&
        queueEntryId(item) !== entryIdOf(player.displayedTrack),
    );
    if (items.length === 0) return;
    await TrackPlayer.updateTracks(items.map(toEngineTrack));
  });
}

/** Keep playing the current track and select fresh sources for the rest. */
export function refreshTranscoding(): void {
  if (
    queueMetered === isMetered() &&
    queueTranscoding === getPlaybackSettings().transcoding
  )
    return;
  notePlayer(`transcoding source changed metered=${isMetered()}`);
  void inTurn(async () => {
    const qualityOf = (item: PlayerTrack) => {
      const request = transcodeFor(item);
      const saved = savedCopyOf(item, request) !== null;
      return `${request ? transcodeKey(request) : ""}:${saved}`;
    };
    const before = player.queueOrder.map(qualityOf);
    readQueueQuality();
    if (!player.currentPlaylistId) return;
    const changed = player.queueOrder.filter(
      (item, index) =>
        queueEntryId(item) !== entryIdOf(player.displayedTrack) &&
        before[index] !== qualityOf(item),
    );
    if (changed.length) {
      await TrackPlayer.updateTracks(changed.map(toEngineTrack));
      updatePrefetchWindow();
    }
  });
}
