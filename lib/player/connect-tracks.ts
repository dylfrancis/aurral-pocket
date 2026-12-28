import {
  authenticatedClipUrl,
  buildAuthenticatedUrl,
  getServerUrl,
} from "@/lib/api/client";
import {
  favoriteEntityId,
  trackFavoriteOf,
  type TrackFavorite,
} from "@/lib/api/library";
import { clipSearchPath } from "@/lib/api/previews";
import { isRecord } from "@/lib/is-record";
import type { RadioSeed } from "@/lib/api/radio";
import { audioFormatLabel } from "@/lib/player/audio-format";
import { asQueueEntries } from "@/lib/player/queue-edits";
import { pageSource, sourcePage, stationPage } from "@/lib/player/queue-page";
import type { RadioStation } from "@/lib/player/radio";
import type { SongList } from "@/lib/player/song-list";
import {
  libraryIdsOf,
  librarySongField,
  queueEntryId,
  secondsOf,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import {
  MAX_CONNECT_MESSAGE_BYTES,
  MAX_CONNECT_QUEUE_ENTRIES,
  type ConnectCommand,
  type ConnectQueueSource,
  type ConnectTrack,
  type ConnectTransferPayload,
  type ConnectRepeatMode,
} from "@/lib/types/player-connect";

/*
 * Tracks and queues as Aurral's players hand them to each other. What goes out
 * carries the server's own paths and never a session token or a proxy header:
 * each player adds its own. What comes in plays only from this server's paths,
 * rebuilt with this phone's session.
 */

/** Aurral's limits on a track's fields; a longer one drops the whole message. */
const MAX_TEXT = 300;
const MAX_PATH = 1000;
const MAX_ID = 128;
const MAX_MBID = 64;
const MAX_LABEL = 200;

/** Autoplay's tracks, as the web player marks them. */
export const AUTOPLAY_SOURCE: ConnectQueueSource = {
  type: "autoplay",
  id: "autoplay",
  label: "Autoplay",
};

/**
 * The web player's name for a file's type, from the player's label. It names
 * a container, not a codec, so ALAC and AAC both go as "m4a". Opus has none.
 */
const STREAM_FORMATS: Record<string, string> = {
  FLAC: "flac",
  ALAC: "m4a",
  AAC: "m4a",
  M4A: "m4a",
  MP3: "mp3",
  Vorbis: "ogg",
  WAV: "wav",
};

/** File types that say what's in them, as the player labels them. */
const PLAIN_FORMATS: Record<string, string> = {
  flac: "FLAC",
  mp3: "MP3",
  mpeg: "MP3",
  aac: "AAC",
  wav: "WAV",
};

function withoutToken(raw: string): string {
  const [base, query] = raw.split("?", 2);
  if (query === undefined) return raw;
  const kept = query
    .split("&")
    .filter((pair) => pair !== "" && pair.split("=")[0] !== "token");
  return kept.length > 0 ? `${base}?${kept.join("&")}` : base;
}

/**
 * How another player can load `raw`: a path on the server, as "/api/…", or
 * another host's URL as it is. Never with a session token.
 */
function shareable(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const server = getServerUrl();
  const path =
    server && raw.startsWith(`${server}/`) ? raw.slice(server.length) : raw;
  return withoutToken(path);
}

/**
 * A path another player sent, as one of this server's API paths without the
 * "/api": null for another host's URL, which this phone won't fetch for it.
 */
function apiPathOf(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return withoutToken(raw).replace(/^\/api(?=\/)/, "");
}

function truncated(value: string, max = MAX_TEXT): string {
  return value.length > max ? value.slice(0, max) : value;
}

function shortOrNull(value: string | null | undefined, max: number) {
  return value && value.length <= max ? value : null;
}

function favoriteIdOf(favorite: TrackFavorite | null): string | null {
  return favorite
    ? shortOrNull(favoriteEntityId(favorite.kind, favorite.key), MAX_ID)
    : null;
}

/**
 * A queue entry as another player takes it. Null when it has nothing the
 * other player could load.
 */
export function toConnectTrack(
  item: PlayerTrack,
  entryId: string = queueEntryId(item),
): ConnectTrack | null {
  const src = item.streamPath
    ? `/api${item.streamPath}`
    : shareable(item.clipPath ?? item.url);
  if (!src || src.length > MAX_PATH || entryId.length > MAX_ID) return null;
  if (item.id.length > MAX_ID) return null;
  const ids =
    libraryIdsOf(
      item.streamPath?.replace(
        "/library/canonical-stream/",
        "/library/stream/",
      ) ?? null,
    ) ?? item.librarySong;
  const artwork = shareable(item.coverPath) ?? shareable(item.artwork);
  return {
    entryId,
    id: item.id,
    title: truncated(item.title),
    artist: truncated(item.artist),
    album: truncated(item.album),
    src,
    artwork: shortOrNull(artwork, MAX_PATH),
    durationMs: item.duration > 0 ? Math.round(item.duration * 1000) : null,
    streamFormat:
      (item.audioFormat && STREAM_FORMATS[item.audioFormat]) ?? null,
    ...(item.isPreview && { isPreview: true }),
    ...((item.streamPath || item.clipPath) &&
      item.recordHistory !== false && { recordHistory: true }),
    artistMbid: shortOrNull(item.artistMbid, MAX_MBID),
    albumMbid: shortOrNull(item.albumMbid, MAX_MBID),
    trackMbid: shortOrNull(item.trackMbid, MAX_MBID),
    libraryTrackId: shortOrNull(ids?.libraryTrackId, MAX_ID),
    libraryAlbumId: shortOrNull(ids?.libraryAlbumId, MAX_ID),
    favoriteId: favoriteIdOf(item.favorite),
    ...(item.autoplay && { queueSource: AUTOPLAY_SOURCE }),
  };
}

/** The fields a track keeps whether it plays here or only shows here. */
function sharedFields(track: ConnectTrack) {
  const coverPath = apiPathOf(track.artwork);
  return {
    id: String(track.id),
    title: track.title || "Unknown Track",
    artist: track.artist,
    album: track.album,
    duration: secondsOf(track.durationMs),
    // Covers load from the server root, unlike streams.
    coverPath: coverPath ? `/api${coverPath}` : null,
    artwork:
      track.artwork && !track.artwork.startsWith("/") ? track.artwork : null,
    trackMbid: track.trackMbid ?? null,
    artistMbid: track.artistMbid ?? null,
    albumMbid: track.albumMbid ?? null,
    favorite: trackFavoriteOf(track.favoriteId),
    ...librarySongField(apiPathOf(track.src), track),
    albumRef:
      track.libraryAlbumId == null ? null : String(track.libraryAlbumId),
    audioFormat: audioFormatLabel(null, track.streamFormat ?? null),
    ...(track.isPreview && { isPreview: true }),
    recordHistory: track.recordHistory === true,
    ...(track.queueSource?.type === AUTOPLAY_SOURCE.type && {
      autoplay: true,
    }),
  } satisfies Omit<PlayerTrack, "url" | "streamPath">;
}

/**
 * Where a preview's clip is: as the other player had it, when that's on this
 * server, or else where the server looks one up.
 */
function clipPathOf(track: ConnectTrack): string {
  const path = apiPathOf(track.src);
  return path
    ? `/api${path}`
    : clipSearchPath(track.artist, track.title, track.durationMs);
}

/**
 * Another player's track, to play here with this phone's session. Null for
 * one that isn't on this server, or while signed out.
 */
export function playableConnectTrack(track: ConnectTrack): PlayerTrack | null {
  if (track.isPreview) {
    const clipPath = clipPathOf(track);
    const url = authenticatedClipUrl(clipPath);
    return url
      ? { ...sharedFields(track), url, streamPath: null, clipPath }
      : null;
  }
  const streamPath = apiPathOf(track.src);
  const url = streamPath && buildAuthenticatedUrl(streamPath);
  return url ? { ...sharedFields(track), url, streamPath } : null;
}

/**
 * Another player's queue entry, to show here while this phone controls it.
 * It keeps that player's entry id, which its commands name.
 */
export function shownConnectTrack(track: ConnectTrack): PlayerTrack {
  return {
    ...sharedFields(track),
    // An .m4a or .ogg could hold either of two codecs, so the Library names
    // it instead (see useLibraryTrackDetails).
    audioFormat: PLAIN_FORMATS[track.streamFormat?.toLowerCase() ?? ""] ?? null,
    url: "",
    streamPath: track.isPreview ? null : apiPathOf(track.src),
    ...(track.isPreview && { clipPath: clipPathOf(track) }),
    queueId: track.entryId,
  };
}

export function connectSourceOf(
  album: PlayerAlbumContext | null,
  station: RadioStation | null,
): ConnectQueueSource | null {
  if (!album) return null;
  const label = truncated(album.albumTitle, MAX_LABEL);
  if (station) {
    const name = truncated(station.label, MAX_ID);
    return { type: "radio", id: name, label, seed: station.seed };
  }
  const source = album.page && pageSource(album.page);
  if (source && String(source.id).length <= MAX_ID) {
    return { ...source, label };
  }
  if (album.playlistId && album.playlistId.length <= MAX_ID) {
    return { type: "playlist", id: album.playlistId, label };
  }
  if (album.albumRef && album.albumRef.length <= MAX_ID) {
    return { type: "album", id: album.albumRef, label };
  }
  return {
    type: "queue",
    id: truncated(album.albumTitle, MAX_ID),
    label,
    ...(album.songList && { libraryQueue: connectSongList(album.songList) }),
  };
}

/**
 * A partly loaded Songs list as the web player keeps one, so its Shuffle draws
 * from the whole list. Without `nextOffset`, it leaves the songs it was sent
 * alone otherwise.
 */
export function connectSongList({
  startId: _startId,
  nextOffset: _nextOffset,
  ...spec
}: SongList): Record<string, unknown> {
  return { ...spec, partial: true, hasMore: true };
}

/** A queue's source as the player names it here, as "Next from …". */
export function albumContextOf(
  source: ConnectQueueSource | null | undefined,
  fallbackTitle = "",
): PlayerAlbumContext {
  const station = stationOf(source);
  return {
    albumTitle: source?.label || fallbackTitle,
    artistName: "",
    coverPath: null,
    artworkUrl: null,
    albumMbid: null,
    artistMbid: null,
    page: station ? stationPage(station) : source ? sourcePage(source) : null,
  };
}

/** A station a source carries on with, as a radio started elsewhere does. */
export function stationOf(
  source: ConnectQueueSource | null | undefined,
): RadioStation | null {
  if (source?.type !== "radio" || !isRecord(source.seed)) return null;
  return {
    seed: source.seed as RadioSeed,
    label: source.label?.replace(/ Radio$/, "") || String(source.id),
  };
}

/**
 * A repeat mode another player sent, as this phone repeats. Newer Aurral
 * players also send "smart" (Smart Repeat), which loops the song at matching
 * beats: here it repeats the song.
 */
export function repeatModeOf(mode: string | undefined): ConnectRepeatMode {
  if (mode === "all" || mode === "one") return mode;
  return mode === "smart" ? "one" : "off";
}

/** A queue in play order, with the order it had before any shuffle. */
export type QueueInOrder = {
  items: PlayerTrack[];
  original: PlayerTrack[];
  /** Where in `items` the current entry is; -1 with none. */
  currentIndex: number;
};

/**
 * Up to `limit` entries around the current one, in the queue's own order with
 * the order they play in. Null with no current entry.
 */
export function queueWindow(
  { items, original, currentIndex }: QueueInOrder,
  limit = MAX_CONNECT_QUEUE_ENTRIES,
): {
  windowStart: number;
  queue: ConnectTrack[];
  playbackOrder: number[];
  currentIndex: number;
} | null {
  if (currentIndex < 0 || items.length === 0) return null;
  const size = Math.max(1, Math.min(limit, MAX_CONNECT_QUEUE_ENTRIES));
  const start = windowStart(items.length, currentIndex, size);
  const played = items.slice(start, start + size);
  // In the order before shuffle, when that order holds the same entries.
  const kept = new Set(played.map(queueEntryId));
  const unshuffled = original.filter((item) => kept.has(queueEntryId(item)));
  const natural = unshuffled.length === played.length ? unshuffled : played;
  const queue: ConnectTrack[] = [];
  const indexOf = new Map<string, number>();
  for (const item of natural) {
    const track = toConnectTrack(item);
    if (!track) continue;
    indexOf.set(track.entryId, queue.length);
    queue.push(track);
  }
  const playbackOrder: number[] = [];
  let current = -1;
  played.forEach((item, at) => {
    const index = indexOf.get(queueEntryId(item));
    if (index === undefined) return;
    if (start + at === currentIndex) current = playbackOrder.length;
    playbackOrder.push(index);
  });
  if (current < 0) return null;
  return { windowStart: start, queue, playbackOrder, currentIndex: current };
}

/** Entries kept before the current one in a window, for Previous. */
const KEPT_BEHIND = 20;

/**
 * Where a window of `limit` of `length` entries around entry `at` starts:
 * some before it, the rest after.
 */
export function windowStart(length: number, at: number, limit: number) {
  if (length <= limit) return 0;
  const behind = Math.min(KEPT_BEHIND, limit - 1);
  return Math.max(0, Math.min(at - behind, length - limit));
}

/** Smaller and smaller windows, until one fits in a message. */
const WINDOW_LIMITS = [MAX_CONNECT_QUEUE_ENTRIES, 200, 60, 20] as const;

/**
 * The largest of `build`'s windows that `fits`, trying smaller ones in turn.
 * Null when none fits, or once `build` has none to give.
 */
export function largestThatFits<T>(
  build: (limit: number) => T | null,
  fits: (candidate: T) => boolean,
): T | null {
  for (const limit of WINDOW_LIMITS) {
    const candidate = build(limit);
    if (candidate === null) return null;
    if (fits(candidate)) return candidate;
  }
  return null;
}

/**
 * The queue as a move to another player sends it: as many entries around the
 * current one as fit in a socket message. Null with no current entry.
 */
export function transferPayloadOf(
  queue: QueueInOrder,
  rest: Omit<
    ConnectTransferPayload,
    "queue" | "playbackOrder" | "currentIndex"
  >,
  fits: (payload: ConnectTransferPayload) => boolean,
): ConnectTransferPayload | null {
  const position = Math.max(
    0,
    Number.isFinite(rest.position) ? rest.position : 0,
  );
  return largestThatFits((limit) => {
    const window = queueWindow(queue, limit);
    return (
      window && {
        queue: window.queue,
        playbackOrder: window.playbackOrder,
        currentIndex: window.currentIndex,
        ...rest,
        position,
      }
    );
  }, fits);
}

export type ArrivingQueue = QueueInOrder & {
  position: number;
  shuffle: boolean;
  repeat: ConnectRepeatMode;
  album: PlayerAlbumContext;
  station: RadioStation | null;
  play: boolean;
};

/**
 * A moved queue as it plays here. Entries that can't play here stay out; null
 * when the current one can't. A song queued twice gets a copy's queue id.
 */
export function arrivingQueue(
  payload: ConnectTransferPayload,
): ArrivingQueue | null {
  const playable = payload.queue.map(playableConnectTrack);
  const entries = asQueueEntries(
    playable.filter((item): item is PlayerTrack => !!item),
    [],
  );
  let next = 0;
  const entryAt = playable.map((item) => (item ? entries[next++] : null));
  const currentQueueIndex = payload.playbackOrder[payload.currentIndex];
  const current =
    currentQueueIndex === undefined ? null : entryAt[currentQueueIndex];
  if (!current) return null;
  const items = payload.playbackOrder
    .map((index) => entryAt[index])
    .filter((item): item is PlayerTrack => !!item);
  return {
    items,
    original: entries,
    currentIndex: items.indexOf(current),
    position: payload.position,
    shuffle: payload.isShuffleEnabled,
    repeat: repeatModeOf(payload.repeatMode),
    album: albumContextOf(payload.source),
    station: stationOf(payload.source),
    play: payload.autoplay,
  };
}

/** Bytes of `value` as JSON, as Aurral counts a message. */
export function jsonBytes(value: unknown): number {
  const json = JSON.stringify(value);
  let bytes = 0;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      // A surrogate pair is one character of four bytes.
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/** Whether Aurral takes `message` rather than dropping it. */
export function fitsInMessage(message: unknown): boolean {
  return jsonBytes(message) <= MAX_CONNECT_MESSAGE_BYTES;
}

/** Room for any request id this phone makes. */
const REQUEST_ID_ROOM = "x".repeat(48);

export function fitsAsCommand(
  targetClientId: string,
  command: ConnectCommand,
): boolean {
  return fitsInMessage({
    type: "player_command",
    requestId: REQUEST_ID_ROOM,
    targetClientId,
    command,
  });
}
