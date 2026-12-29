import { useMemo, useSyncExternalStore } from "react";
import {
  Directory,
  DownloadTask,
  File,
  Paths,
  type DownloadProgress,
} from "expo-file-system";
import { buildAuthenticatedUrl, customHeadersFor } from "@/lib/api/client";
import {
  conversionHasEndedBy,
  fetchTranscodedAudio,
  flacCopyUrl,
} from "@/lib/api/transcoding";
import { isRecord } from "@/lib/is-record";
import { createListeners } from "@/lib/listeners";
import {
  MAX_ATTEMPTS,
  RETRY_DELAY_MS,
  contentExtension,
  deleteQuietly,
  downloadHold,
  downloadHoldKnown,
  enginePath,
  fileName,
  httpStatusOf,
  onDownloadHoldChange,
} from "@/lib/offline/download";
import { isOffline } from "@/lib/offline/network";
import {
  getPlaybackSettings,
  onPlaybackSettingsChange,
} from "@/lib/player/playback-settings";
import { notePlayer } from "@/lib/player/player-log";
import { AppStorage } from "@/lib/storage";
import { timeoutSignal } from "@/lib/timeout-signal";
import {
  needsFlacCopy,
  transcodeKey,
  TRANSCODE_OUTPUT,
  type TranscodeRequest,
} from "@/lib/player/transcoding";

/**
 * Tracks fetched to the phone ahead of the queue, so a drop in signal doesn't
 * stop the music. The player names what it wants, in the order it will play,
 * and plays a fetched track from its file.
 *
 * The files take no more than the cache size in Settings. Past it, the least
 * recently played go first, but never the one playing.
 * Saved albums live apart, in lib/offline/saved-library.ts, and don't count.
 *
 * Like offline saves, no session token is written: each download builds its
 * URL from the token of the moment, and a refused one waits for the next. The
 * cache goes at sign-out, when another account opens and at the 30-day reset.
 *
 * A fetch waits while the playing song's stream is short: on a weak
 * connection the two would share the bandwidth.
 */

export type PrefetchTrack = {
  id: string;
  streamPath: string;
  /** As the player names it, such as "FLAC", for the file's extension. */
  audioFormat?: string | null;
  transcode?: TranscodeRequest;
};

type CachedFile = {
  name: string;
  bytes: number;
  /** When the track last played, or was fetched, for evicting the oldest. */
  usedAt: number;
  /** Absent on the server's original stream. */
  transcode?: TranscodeRequest;
};

type Snapshot = { files: Record<string, CachedFile> };

// 2 starts every cache over, to drop the ALAC files Android fetched before it
// played Aurral's FLAC copy.
const RECORD_VERSION = 2;
/**
 * A conversion comes as fast as Aurral makes it, so a long track on a slow
 * connection can take minutes. Only this long without a byte ends it.
 */
const TRANSCODE_STALL_MS = 30_000;
/**
 * Seconds of the playing song's stream the player needs ahead of what it plays
 * before a fetch starts or goes on.
 */
const BUFFER_TO_FETCH_S = 20;
/** Below this many seconds ahead, a fetch of an original under way stops. */
const BUFFER_TO_PAUSE_S = 10;
const BUFFER_CHECK_MS = 2_000;
/** A player that doesn't say within this long holds no fetch back. */
const BUFFER_ANSWER_MS = 3_000;

let snapshot: Snapshot = { files: {} };
let loaded: Promise<void> | null = null;
let lastWrite: Promise<void> = Promise.resolve();
/** In play order. */
let wanted: PrefetchTrack[] = [];
/** Its file is never evicted. */
let playingId: string | null = null;
let isPlaying = false;
/** Set by Clear Cache, so the space it freed stays free until another track plays. */
let waitForNextTrack = false;
let pumping = false;
/** The server refused the session. Waits for a new token. */
let refused = false;
let inFlight: {
  trackId: string;
  quality?: string;
  cancel: () => void;
  cancelled: boolean;
} | null = null;
/**
 * An original fetched part way, for the next try to go on from. Fetches go one
 * at a time, so there's at most one.
 */
let partFetched: {
  trackId: string;
  name: string;
  /** Android's is the length of the file so far; iOS keeps the bytes itself. */
  resumeData: string;
  bytes: number;
  firstTryAt: number;
} | null = null;
/**
 * Originals whose server started a fetch over instead of going on with it.
 * They aren't stopped for the stream again, as each stop would start them over.
 */
const unresumable = new Set<string>();
let readStreamAhead: () => Promise<number> = () => Promise.resolve(Infinity);
const transcodes = new Map<
  string,
  { controller: AbortController; result: Promise<string | null> }
>();
const attempts = new Map<string, number>();
/**
 * Conversions, by track and quality, that came out bigger than the cache
 * holds. They aren't fetched again until the cache size changes.
 */
const oversized = new Set<string>();
/** The server refused or lost these files, or they wouldn't play. They stream instead. */
const failed = new Set<string>();
/**
 * A lost connection or busy server outlasted the retries. Tried again when
 * the player wants something else.
 */
const gaveUp = new Set<string>();
/**
 * Sizes learned from a fetch, so a track that wouldn't fit isn't fetched
 * again only to go back out.
 */
const knownBytes = new Map<string, number>();
/**
 * Tracks whose files went missing, as when Android clears the cache folder
 * for room while the app runs. Kept until the player has said so once, or the
 * track is fetched again.
 */
const lostFiles = new Set<string>();
let lostCheckQueued = false;
const listeners = createListeners();
const changeListeners = createListeners<[trackIds: string[]]>();
const refusedListeners = createListeners();

function cacheDirectory(): Directory {
  return new Directory(Paths.cache, "prefetch");
}

function fileFor(name: string): File {
  return new File(cacheDirectory(), name);
}

function commit(next: Snapshot, { persist = true } = {}): void {
  snapshot = next;
  if (persist) write();
  listeners.emit();
}

function write(): void {
  const record = JSON.stringify({
    version: RECORD_VERSION,
    files: snapshot.files,
  });
  lastWrite = lastWrite
    .then(() => AppStorage.setAudioCache(record))
    .catch(() => {});
}

/** Tell the player which tracks gained or lost their file. */
function announce(trackIds: string[]): void {
  if (trackIds.length === 0) return;
  changeListeners.emit(trackIds);
}

function load(): Promise<void> {
  loaded ??= (async () => {
    const files = reconcile(parseRecord(await AppStorage.getAudioCache()));
    commit({ files }, { persist: false });
    write();
    // A queue built before the record was read streams these.
    announce(Object.keys(files));
    onDownloadHoldChange((hold) => {
      if (hold === null) {
        void fetchWanted();
        return;
      }
      // A fetch going on Wi-Fi doesn't carry on over cellular.
      if (hold === "wifi") cancelInFlight();
    });
    let cap = getPlaybackSettings().cacheBytes;
    onPlaybackSettingsChange(() => {
      const next = getPlaybackSettings().cacheBytes;
      if (next !== cap) {
        cap = next;
        oversized.clear();
      }
      fitInCap();
      void fetchWanted();
    });
  })();
  return loaded;
}

/**
 * A file the record names but that's gone is forgotten, as the system may
 * clear a cache. A file the record doesn't know, as from a fetch the app
 * didn't see finish, is deleted.
 */
function reconcile(
  files: Record<string, CachedFile>,
): Record<string, CachedFile> {
  const result: Record<string, CachedFile> = {};
  try {
    const directory = cacheDirectory();
    directory.create({ intermediates: true, idempotent: true });
    const knownNames = new Set<string>();
    for (const [id, file] of Object.entries(files)) {
      if (!fileFor(file.name).exists) continue;
      result[id] = file;
      knownNames.add(file.name);
    }
    for (const entry of directory.list()) {
      if (entry instanceof File && !knownNames.has(entry.name)) {
        deleteQuietly(entry);
      }
    }
  } catch {
    return files;
  }
  return result;
}

export function audioCacheReady(): Promise<void> {
  return load().catch(() => {});
}

/**
 * The path of a fetched track's file, for the player to use in place of its
 * stream. Null once the file is gone, and the record then forgets it.
 */
export function cachedFilePath(
  trackId: string,
  quality?: TranscodeRequest,
): string | null {
  const file = snapshot.files[trackId];
  if (!file || !(isOffline() || matchesQuality(file, quality))) return null;
  const onDisk = fileFor(file.name);
  if (!isOnDisk(onDisk)) {
    lostFiles.add(trackId);
    forgetLostFilesSoon();
    return null;
  }
  return enginePath(onDisk);
}

/** A check that fails counts the file as there: only one surely gone is forgotten. */
function isOnDisk(file: File): boolean {
  try {
    return file.exists;
  } catch {
    return true;
  }
}

/**
 * Not at once: a screen can ask while it draws, and the change would redraw
 * others mid-draw.
 */
function forgetLostFilesSoon(): void {
  if (lostCheckQueued) return;
  lostCheckQueued = true;
  queueMicrotask(() => {
    lostCheckQueued = false;
    forgetLostFiles();
  });
}

/**
 * Forget the files that are gone, as Android clears the cache folder for room
 * while the app runs. Their tracks stream instead, and the ones up next are
 * fetched again.
 */
function forgetLostFiles(): void {
  const files: Record<string, CachedFile> = {};
  const lost: string[] = [];
  for (const [id, file] of Object.entries(snapshot.files)) {
    if (isOnDisk(fileFor(file.name))) files[id] = file;
    else lost.push(id);
  }
  if (lost.length === 0) return;
  notePlayer(`cached files gone, forgotten: count=${lost.length}`);
  lost.forEach((id) => lostFiles.add(id));
  commit({ files });
  announce(lost);
  void fetchWanted();
}

/**
 * Whether the track's file went missing since the player last said so. True
 * once per loss: passed over again, it goes silently, like any other track.
 */
export function takeLostFile(trackId: string): boolean {
  return lostFiles.delete(trackId);
}

/**
 * For a player that failed on a fetched file that's there: the file goes, and
 * the track streams until the app restarts. False when `path` isn't the
 * track's fetched file.
 */
export function dropUnplayableFile(trackId: string, path: string): boolean {
  const { [trackId]: file, ...files } = snapshot.files;
  if (!file || path !== enginePath(fileFor(file.name))) return false;
  notePlayer(`cached file won't play, dropped: id=${trackId} ${file.name}`);
  deleteQuietly(fileFor(file.name));
  failed.add(trackId);
  lostFiles.add(trackId);
  commit({ files });
  announce([trackId]);
  return true;
}

export function cachedTranscode(
  trackId: string,
  url: string,
): TranscodeRequest | undefined {
  const file = snapshot.files[trackId];
  return file?.transcode && url === enginePath(fileFor(file.name))
    ? file.transcode
    : undefined;
}

function cancelJob(key: string): void {
  transcodes.get(key)?.controller.abort();
}

export function cancelTranscodes(): void {
  [...transcodes.keys()].forEach(cancelJob);
}

function matchesQuality(file: CachedFile, quality?: TranscodeRequest): boolean {
  // An original already on the phone costs no bandwidth to play.
  return file.transcode
    ? file.transcode.kbps === quality?.kbps &&
        file.transcode.format === quality.format
    : !quality?.required;
}

/** Wait for a complete file so the native player doesn't need server byte ranges. */
export function cacheTranscodedTrack(
  id: string,
  streamPath: string,
  quality: TranscodeRequest,
): Promise<string | null> {
  const cached = cachedFilePath(id, quality);
  if (cached || isOffline()) return Promise.resolve(cached);
  const key = `${id}:${transcodeKey(quality)}`;
  if (oversized.has(key)) return Promise.resolve(null);
  const pending = transcodes.get(key);
  if (pending) return pending.result;

  const controller = new AbortController();
  const result = writeTranscodedTrack(id, streamPath, quality, controller)
    .catch((error) => {
      noteRefusal(error);
      return null;
    })
    .finally(() => transcodes.delete(key));
  transcodes.set(key, { controller, result });
  return result;
}

/**
 * The session may be gone, as when a fetch ahead is refused. One check
 * answers every refusal until a new token or the check says go on.
 */
function noteRefusal(error: unknown): void {
  if (httpStatusOf(error) !== 401 || refused) return;
  refused = true;
  refusedListeners.emit();
}

/**
 * Whether Aurral makes the conversion now, for a player whose stream of it
 * failed. Only its first bytes are read.
 */
export async function checkConversion(
  streamPath: string,
  quality: TranscodeRequest,
): Promise<boolean> {
  const stall = timeoutSignal(TRANSCODE_STALL_MS);
  try {
    const body = await fetchTranscodedAudio(streamPath, quality, stall.signal);
    if (!body) return false;
    const reader = body.getReader();
    try {
      const { value } = await reader.read();
      return !stall.signal.aborted && (value?.byteLength ?? 0) > 0;
    } finally {
      await reader.cancel().catch(() => {});
    }
  } catch (error) {
    noteRefusal(error);
    return false;
  } finally {
    stall.clear();
  }
}

/**
 * Whether a conversion Aurral does make has nothing left `seconds` in, for a
 * player whose stream from there failed. False when the server doesn't say.
 */
export async function conversionEndsBefore(
  streamPath: string,
  quality: TranscodeRequest,
  seconds: number,
): Promise<boolean> {
  const stall = timeoutSignal(TRANSCODE_STALL_MS);
  try {
    return await conversionHasEndedBy(
      streamPath,
      quality,
      seconds,
      stall.signal,
    );
  } catch {
    return false;
  } finally {
    stall.clear();
  }
}

async function writeTranscodedTrack(
  id: string,
  streamPath: string,
  quality: TranscodeRequest,
  controller: AbortController,
): Promise<string | null> {
  const { signal } = controller;
  let stall = setTimeout(() => controller.abort(), TRANSCODE_STALL_MS);
  const name = fileName(
    `${id}_transcoded_${transcodeKey(quality)}`,
    TRANSCODE_OUTPUT[quality.format].extension,
    null,
  );
  const destination = fileFor(name);
  let complete = false;
  try {
    await load();
    const body = await fetchTranscodedAudio(streamPath, quality, signal);
    if (!body) return null;
    const reader = body.getReader();
    try {
      if (signal.aborted) return null;
      cacheDirectory().create({ intermediates: true, idempotent: true });
      destination.create({ overwrite: true });
      const handle = destination.open();
      let bytes = 0;
      let ended = false;
      try {
        while (!signal.aborted) {
          const { value, done } = await reader.read();
          if (done) {
            ended = true;
            break;
          }
          clearTimeout(stall);
          stall = setTimeout(() => controller.abort(), TRANSCODE_STALL_MS);
          bytes += value.byteLength;
          if (bytes > getPlaybackSettings().cacheBytes) {
            oversized.add(`${id}:${transcodeKey(quality)}`);
            return null;
          }
          await handle.writeBytes(value);
        }
      } finally {
        handle.close();
      }
      complete = ended && !signal.aborted && bytes > 0;
      if (!complete) return null;
      storeFile(id, { name, bytes, usedAt: Date.now(), transcode: quality });
      return cachedFilePath(id, quality);
    } finally {
      if (!complete) await reader.cancel().catch(() => {});
    }
  } finally {
    clearTimeout(stall);
    if (!complete) deleteQuietly(destination);
  }
}

function storeFile(id: string, file: CachedFile): void {
  const previous = snapshot.files[id];
  if (previous && previous.name !== file.name) {
    deleteQuietly(fileFor(previous.name));
  }
  lostFiles.delete(id);
  commit({ files: { ...snapshot.files, [id]: file } });
  fitInCap();
  if (snapshot.files[id]) announce([id]);
}

/**
 * The tracks the player wants on the phone, in play order, and the one it's
 * on. They're fetched one at a time while `playing` is true: a paused player
 * starts no fetch, and one under way finishes. While the playing song's stream
 * is short, they wait.
 */
export function setPrefetchWindow(
  upcoming: PrefetchTrack[],
  current: string | null,
  playing: boolean,
): void {
  const sameTracks =
    current === playingId &&
    upcoming.length === wanted.length &&
    upcoming.every(
      (track, index) =>
        track.id === wanted[index].id &&
        track.transcode?.kbps === wanted[index].transcode?.kbps &&
        track.transcode?.format === wanted[index].transcode?.format,
    );
  if (sameTracks && playing === isPlaying) return;
  isPlaying = playing;
  if (sameTracks) {
    if (isPlaying) void fetchWanted();
    return;
  }
  wanted = upcoming;
  const moved = current !== playingId;
  if (moved) waitForNextTrack = false;
  playingId = current;
  // On each new track, so the tracks ahead stream rather than fail on files
  // that went since the last.
  if (moved) forgetLostFiles();
  gaveUp.clear();
  if (
    partFetched &&
    !upcoming.some((track) => track.id === partFetched?.trackId)
  ) {
    dropPartFetched();
  }
  if (
    inFlight &&
    // A fetch of the playing track goes on, but not its conversion, which the
    // player streams instead.
    (current !== inFlight.trackId || inFlight.quality !== undefined) &&
    !upcoming.some(
      (track) =>
        track.id === inFlight?.trackId &&
        (track.transcode ? transcodeKey(track.transcode) : undefined) ===
          inFlight.quality,
    )
  ) {
    cancelInFlight();
  }
  // Nothing waits on a conversion for a track the player has moved past, or
  // at a quality it no longer wants. The playing track streams its own.
  const upcomingKeys = new Set(
    upcoming.flatMap((track) =>
      track.transcode ? [`${track.id}:${transcodeKey(track.transcode)}`] : [],
    ),
  );
  for (const key of transcodes.keys()) {
    if (!upcomingKeys.has(key)) cancelJob(key);
  }
  void fetchWanted();
}

/**
 * How the player reads the seconds of the playing song's stream that have
 * arrived and not played: Infinity when nothing more has to come, as for a file.
 */
export function setStreamAheadReader(read: () => Promise<number>): void {
  readStreamAhead = read;
}

async function streamAhead(): Promise<number> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readStreamAhead(),
      new Promise<number>((resolve) => {
        timer = setTimeout(() => resolve(Infinity), BUFFER_ANSWER_MS);
      }),
    ]);
  } catch {
    return Infinity;
  } finally {
    clearTimeout(timer);
  }
}

/** Moves the track to the back of the eviction order. */
export function markPlayed(trackId: string): void {
  const file = snapshot.files[trackId];
  if (!file) return;
  commit({
    files: { ...snapshot.files, [trackId]: { ...file, usedAt: Date.now() } },
  });
}

/** Fetching stopped on a refused session can go on: the token has changed. */
export function resumePrefetch(): void {
  refused = false;
  void fetchWanted();
}

/**
 * The server refused the session, and neither a new token nor a session check
 * has said to go on since.
 */
export function sessionRefused(): boolean {
  return refused;
}

/** Hear about the server refusing the session mid-fetch. Returns unsubscribe. */
export function onPrefetchRefused(listener: () => void): () => void {
  return refusedListeners.add(listener);
}

/**
 * Hear which tracks gained or lost their file, so queued ones can switch
 * between the file and the stream. Returns unsubscribe.
 */
export function onCachedFilesChange(
  listener: (trackIds: string[]) => void,
): () => void {
  return changeListeners.add(listener);
}

/**
 * Delete every fetched file but the one playing: deleting that would break a
 * seek. The tracks up next go back to their streams, and fetching starts again
 * with the next track. Saves are never touched: they live in another folder.
 */
export function clearAudioCache(): Promise<void> {
  return load().then(() => {
    cancelInFlight();
    cancelTranscodes();
    dropPartFetched();
    waitForNextTrack = true;
    const files: Record<string, CachedFile> = {};
    const removed: string[] = [];
    for (const [id, file] of Object.entries(snapshot.files)) {
      if (id === playingId) {
        files[id] = file;
        continue;
      }
      deleteQuietly(fileFor(file.name));
      removed.push(id);
    }
    commit({ files });
    announce(removed);
  });
}

/** Deletes the record too. Leaving an account and the resets call this. */
export function forgetAudioCache(): Promise<void> {
  return load()
    .catch(() => {})
    .then(() => {
      cancelInFlight();
      cancelTranscodes();
      // Its file goes with the folder.
      partFetched = null;
      unresumable.clear();
      wanted = [];
      playingId = null;
      isPlaying = false;
      waitForNextTrack = false;
      refused = false;
      attempts.clear();
      failed.clear();
      gaveUp.clear();
      knownBytes.clear();
      oversized.clear();
      lostFiles.clear();
      const removed = Object.keys(snapshot.files);
      try {
        const directory = cacheDirectory();
        if (directory.exists) directory.delete();
      } catch {}
      commit({ files: {} }, { persist: false });
      announce(removed);
      lastWrite = lastWrite
        .then(() => AppStorage.deleteAudioCache())
        .catch(() => {});
      return lastWrite;
    });
}

function totalBytes(files: Record<string, CachedFile>): number {
  return Object.values(files).reduce((sum, file) => sum + file.bytes, 0);
}

/**
 * Bring the cache under its size. The least recently played go first; then,
 * if what the player wants is too much on its own, the furthest ahead of it.
 * The track playing never goes: deleting it would break a seek.
 */
function fitInCap(): void {
  const cap = getPlaybackSettings().cacheBytes;
  let total = totalBytes(snapshot.files);
  if (total <= cap) return;

  const wantedOrder = new Map(wanted.map((track, index) => [track.id, index]));
  const evictable = Object.entries(snapshot.files)
    .filter(([id]) => id !== playingId)
    .sort(([idA, a], [idB, b]) => {
      const orderA = wantedOrder.get(idA);
      const orderB = wantedOrder.get(idB);
      if (orderA === undefined && orderB === undefined) {
        return a.usedAt - b.usedAt;
      }
      if (orderA === undefined) return -1;
      if (orderB === undefined) return 1;
      return orderB - orderA;
    });

  const files = { ...snapshot.files };
  const removed: string[] = [];
  for (const [id, file] of evictable) {
    if (total <= cap) break;
    deleteQuietly(fileFor(file.name));
    delete files[id];
    total -= file.bytes;
    removed.push(id);
  }
  if (removed.length === 0) return;
  commit({ files });
  announce(removed);
}

/**
 * The first wanted track that's neither on the phone nor refused. Null when
 * there's none, or when the next one wouldn't fit beside the ones before it.
 */
function nextToFetch(): PrefetchTrack | null {
  const cap = getPlaybackSettings().cacheBytes;
  const playingFile =
    playingId && !wanted.some((track) => track.id === playingId)
      ? snapshot.files[playingId]
      : undefined;
  // It's never evicted, so it takes room from the ones ahead.
  let held = playingFile?.bytes ?? 0;
  for (const track of wanted) {
    const file = snapshot.files[track.id];
    if (file && matchesQuality(file, track.transcode)) {
      held += file.bytes;
      continue;
    }
    if (failed.has(track.id) || gaveUp.has(track.id)) continue;
    if (held + (knownBytes.get(track.id) ?? 0) > cap) return null;
    return track;
  }
  return null;
}

function mayFetch(): boolean {
  return isPlaying && !waitForNextTrack && !refused && downloadHold() === null;
}

/**
 * One file at a time, in the order the player will want them, each once the
 * playing song's stream has enough ahead of it.
 */
async function fetchWanted(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    await load();
    await downloadHoldKnown();
    while (mayFetch() && nextToFetch()) {
      if ((await streamAhead()) < BUFFER_TO_FETCH_S) {
        await delay(BUFFER_CHECK_MS);
        continue;
      }
      // Asked again: the window can change while the buffer is read.
      const next = mayFetch() ? nextToFetch() : null;
      if (!next) break;
      await fetchFile(next);
    }
  } catch {
  } finally {
    pumping = false;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchFile(track: PrefetchTrack): Promise<void> {
  if (!track.transcode) return fetchOriginal(track);
  const result = cacheTranscodedTrack(
    track.id,
    track.streamPath,
    track.transcode,
  );
  const job = transcodes.get(`${track.id}:${transcodeKey(track.transcode)}`);
  const download = {
    trackId: track.id,
    quality: transcodeKey(track.transcode),
    cancel: () => job?.controller.abort(),
    cancelled: false,
  };
  inFlight = download;
  try {
    const fetched = await result;
    if (fetched) attempts.delete(track.id);
    if (!fetched && !download.cancelled) {
      // A refused session is no reason to pass the track over once it's
      // back, unless the stream keeps refusing one the check calls fine.
      const tries = refused ? (attempts.get(track.id) ?? 0) + 1 : MAX_ATTEMPTS;
      attempts.set(track.id, tries);
      if (tries >= MAX_ATTEMPTS) {
        attempts.delete(track.id);
        gaveUp.add(track.id);
      }
    }
  } finally {
    if (inFlight === download) inFlight = null;
  }
}

/** The server's file, or Android's FLAC copy of an ALAC one. */
async function fetchOriginal(track: PrefetchTrack): Promise<void> {
  const flacCopy = needsFlacCopy(track.audioFormat);
  const url = flacCopy
    ? flacCopyUrl(track.streamPath)
    : buildAuthenticatedUrl(track.streamPath);
  if (!url) {
    refused = true;
    return;
  }

  const name = fileName(track.id, null, flacCopy ? "FLAC" : track.audioFormat);
  const destination = fileFor(name);
  try {
    // Gone after a forget, or if the system cleared the cache.
    cacheDirectory().create({ intermediates: true, idempotent: true });
  } catch {}
  const earlier =
    partFetched?.trackId === track.id && partFetched.name === name
      ? partFetched
      : null;
  if (!earlier) {
    dropPartFetched();
    deleteQuietly(destination);
  }
  partFetched = null;
  const firstTryAt = earlier?.firstTryAt ?? Date.now();
  const keptBefore = earlier?.bytes ?? 0;
  let received = keptBefore;
  const checkStream = pauseWhenStreamRunsShort(track.id, () => task);
  // Android resumes with a bare Range request, so If-Range has Aurral send the
  // whole file instead when it changed after the first try. iOS resumes as its
  // resume data says, validators included.
  const androidResume = earlier !== null && /^\d+$/.test(earlier.resumeData);
  const options = {
    headers: {
      ...customHeadersFor(url),
      ...(androidResume
        ? { "If-Range": new Date(firstTryAt).toUTCString() }
        : {}),
    },
    // A background session started while the phone is locked can wait on the
    // system. Playing audio keeps the app running, so this one goes now.
    sessionType: "foreground" as const,
    onProgress: ({ bytesWritten }: DownloadProgress) => {
      // Counted from the file's start on both platforms: fewer than were kept
      // means the server sent it from its start.
      if (bytesWritten < keptBefore) unresumable.add(track.id);
      received = bytesWritten;
      checkStream();
    },
  };
  const task = earlier
    ? DownloadTask.fromSavable(
        {
          url,
          fileUri: destination.uri,
          isDirectory: false,
          resumeData: earlier.resumeData,
        },
        options,
      )
    : File.createDownloadTask(url, destination, options);
  const download = {
    trackId: track.id,
    cancel: () => task.cancel(),
    cancelled: false,
  };
  inFlight = download;
  try {
    const downloaded = earlier
      ? await task.resumeAsync()
      : await task.downloadAsync();
    if (download.cancelled) {
      deleteQuietly(destination);
      return;
    }
    if (!downloaded) {
      // Stopped for the stream: the loop waits for it, then goes on from here.
      const kept = keepPartFetched(
        track.id,
        name,
        task.savable().resumeData,
        received,
        firstTryAt,
      );
      if (!kept) unresumable.add(track.id);
      return;
    }
    attempts.delete(track.id);
    const bytes = downloaded.size;
    const storedName = await nameByContent(track.id, name);
    if (download.cancelled) {
      deleteQuietly(fileFor(storedName));
      return;
    }
    knownBytes.set(track.id, bytes);
    storeFile(track.id, { name: storedName, bytes, usedAt: Date.now() });
  } catch (error) {
    if (download.cancelled) {
      deleteQuietly(destination);
      return;
    }
    const status = httpStatusOf(error);
    const kept = keepPartFetched(
      track.id,
      name,
      task.failureResumeData(),
      received,
      firstTryAt,
    );
    if (kept) {
      notePlayer(
        `prefetch dropped, keeps ${megabytes(kept.bytes)} MB: id=${track.id}${status ? ` http=${status}` : ""}`,
      );
    }
    await afterFailure(track.id, status, (kept?.bytes ?? 0) > keptBefore);
    if (failed.has(track.id)) dropPartFetched();
  } finally {
    if (inFlight === download) inFlight = null;
    try {
      task.release();
    } catch {}
  }
}

/** Renames a whole file whose extension isn't its content's. Returns its name. */
async function nameByContent(trackId: string, name: string): Promise<string> {
  const file = fileFor(name);
  const extension = await contentExtension(file);
  const storedName = extension ? fileName(trackId, extension, null) : name;
  if (storedName === name) return name;
  try {
    await file.move(fileFor(storedName), { overwrite: true });
    return storedName;
  } catch {
    return name;
  }
}

/**
 * The check to run as bytes come, at most every BUFFER_CHECK_MS: a fetch that
 * gets nothing takes nothing from the stream.
 */
function pauseWhenStreamRunsShort(
  trackId: string,
  taskOf: () => DownloadTask,
): () => void {
  let checkedAt = Date.now();
  let checking = false;
  return () => {
    if (
      checking ||
      unresumable.has(trackId) ||
      Date.now() - checkedAt < BUFFER_CHECK_MS
    ) {
      return;
    }
    checking = true;
    void streamAhead().then((ahead) => {
      checking = false;
      checkedAt = Date.now();
      const task = taskOf();
      if (ahead >= BUFFER_TO_PAUSE_S || task.state !== "active") return;
      notePlayer(
        `prefetch waits for the stream: id=${trackId} ahead=${ahead.toFixed(1)}s`,
      );
      void task.pauseAsync().catch(() => {});
    });
  };
}

/**
 * Keeps what a stopped fetch has, to go on from: the resume data iOS gives,
 * or else the bytes Android wrote to the file. Nothing kept deletes the file.
 */
function keepPartFetched(
  trackId: string,
  name: string,
  resumeData: string | null | undefined,
  received: number,
  firstTryAt: number,
): typeof partFetched {
  const file = fileFor(name);
  const onDisk = file.exists ? file.size : 0;
  // iOS writes the file only once it's whole.
  const bytes = onDisk > 0 ? onDisk : received;
  const data = resumeData || (onDisk > 0 ? String(onDisk) : null);
  if (!data || bytes === 0) {
    deleteQuietly(file);
    return null;
  }
  partFetched = { trackId, name, resumeData: data, bytes, firstTryAt };
  return partFetched;
}

function dropPartFetched(): void {
  if (!partFetched) return;
  deleteQuietly(fileFor(partFetched.name));
  partFetched = null;
}

function megabytes(bytes: number): string {
  return (bytes / 1_000_000).toFixed(1);
}

async function afterFailure(
  trackId: string,
  status: number | null,
  gotFurther = false,
): Promise<void> {
  // The loop finds the hold and stops; the hold's end starts it again. A
  // dropped connection doesn't use up a try.
  if (status === null && downloadHold() !== null) return;
  // Nor does one that dropped after more of the file came, and the tries start
  // over: the next goes on from there.
  if (status === null && gotFurther) {
    attempts.delete(trackId);
    await delay(RETRY_DELAY_MS);
    return;
  }
  const tries = (attempts.get(trackId) ?? 0) + 1;
  attempts.set(trackId, tries);
  if (status === 401 && tries < MAX_ATTEMPTS) {
    refused = true;
    refusedListeners.emit();
    return;
  }
  const transient = status === null || status === 429 || status >= 500;
  if (!transient && status !== 401) {
    failed.add(trackId);
    return;
  }
  if (tries < MAX_ATTEMPTS) {
    await delay(RETRY_DELAY_MS);
    return;
  }
  attempts.delete(trackId);
  gaveUp.add(trackId);
}

function cancelInFlight(): void {
  if (!inFlight) return;
  inFlight.cancelled = true;
  inFlight.cancel();
}

function subscribe(onStoreChange: () => void): () => void {
  const unsubscribe = listeners.add(onStoreChange);
  void load();
  return unsubscribe;
}

const getSnapshot = () => snapshot;

/** Bytes the fetched-ahead audio takes on the phone. */
export function useCachedBytes(): number {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => totalBytes(state.files), [state]);
}

/** True while a track's fetched file is on the phone. */
export function useIsTrackCached(trackId: string): boolean {
  const getCached = () => trackId in snapshot.files;
  return useSyncExternalStore(subscribe, getCached, getCached);
}

function parseRecord(raw: string | null): Record<string, CachedFile> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== RECORD_VERSION) return {};
    const files: Record<string, CachedFile> = {};
    if (isRecord(parsed.files)) {
      for (const [id, file] of Object.entries(parsed.files)) {
        if (isCachedFile(file)) files[id] = file;
      }
    }
    return files;
  } catch {
    return {};
  }
}

function isCachedFile(value: unknown): value is CachedFile {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.bytes === "number" &&
    typeof value.usedAt === "number" &&
    (value.transcode === undefined ||
      (isRecord(value.transcode) &&
        typeof value.transcode.format === "string" &&
        Object.hasOwn(TRANSCODE_OUTPUT, value.transcode.format) &&
        typeof value.transcode.kbps === "number"))
  );
}
