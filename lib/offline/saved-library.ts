import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Directory, File, Paths } from "expo-file-system";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import {
  FIRST_ACCOUNT_ID,
  activeServerId,
  scopedName,
} from "@/lib/account-scope";
import { accountsReady } from "@/lib/accounts";
import {
  ApiError,
  buildAuthenticatedUrl,
  customHeadersFor,
} from "@/lib/api/client";
import { getFlowStreamPath } from "@/lib/api/flow";
import { getStreamLoudness } from "@/lib/api/loudness";
import { getLyrics } from "@/lib/api/lyrics";
import { flacCopyUrl, transcodedUrl } from "@/lib/api/transcoding";
import { cachedFilePath, useIsTrackCached } from "@/lib/offline/audio-cache";
import {
  MAX_ATTEMPTS,
  RETRY_DELAY_MS,
  deleteQuietly,
  downloadHold,
  downloadHoldKnown,
  enginePath,
  fileName,
  httpStatusOf,
  onDownloadHoldChange,
} from "@/lib/offline/download";
import { isOffline, useIsOffline } from "@/lib/offline/network";
import {
  deleteLyricsFile,
  deleteLyricsFiles,
  deleteLyricsFolder,
  lyricsFileExists,
  lyricsFileName,
  openLyricsFolder,
  readLyricsFile,
  writeLyricsFile,
} from "@/lib/offline/saved-lyrics";
import {
  createSystemDownloadTask,
  forgetSystemDownloads,
  systemDownloadsAvailable,
  takeSystemDownloads,
} from "@/lib/offline/system-downloads";
import { audioFormatLabel } from "@/lib/player/audio-format";
import {
  knownLoudness,
  levelingChoice,
  onLoudnessMeasured,
} from "@/lib/player/loudness";
import { lyricsLookupFor } from "@/lib/player/lyrics";
import {
  getPlaybackSettings,
  onPlaybackSettingsChange,
  playbackSettingsReady,
} from "@/lib/player/playback-settings";
import {
  needsFlacCopy,
  saveQualityKey,
  saveTranscodeFor,
  TRANSCODE_OUTPUT,
  transcodeKey,
  type TranscodeProfile,
  type TranscodeRequest,
} from "@/lib/player/transcoding";
import {
  toSavedTrack,
  upgradeStreamPath,
  type SavedTrack,
} from "@/lib/player/saved-queue";
import { libraryTrackFields, type PlayerTrack } from "@/lib/player/track-item";
import { AppStorage } from "@/lib/storage";
import { isGatewayRunning } from "@/lib/tailscale";
import type { FlowJob, SharedPlaylist } from "@/lib/types/flow";
import type { Album, AlbumTrack, Track } from "@/lib/types/library";
import type { Lyrics, LyricsLookup } from "@/lib/types/lyrics";

/**
 * Albums, playlists and songs saved on the phone for offline play.
 *
 * Pocket downloads the files itself rather than through the audio engine's
 * download manager: that one sends no request headers, and on iOS it keeps an
 * error page as if it were the track. The engine plays a saved track because
 * the player hands it the file's path in place of the stream URL.
 *
 * Each server's saves have a record and folders of their own, since track ids
 * repeat from one server to the next. Only the active account's server is
 * open. Another server's saves wait on the phone, unfinished ones included.
 *
 * Each saved item belongs to the user who saved it, and only that user sees
 * it. Sign-out keeps everything for their return. Removing an account deletes
 * its saves, and the 30-day reset deletes them all.
 *
 * No session token is written: a file keeps the stream path it came from, and
 * each download builds its URL from the token of the moment. A download that
 * outlives its session waits for the next one. Android's DownloadManager does
 * keep a download's URL until the download ends.
 *
 * Favorites can keep an account's favorite songs, and its favorite albums, on
 * the phone. Each is an ordinary song or album save marked `favorite`, so it
 * shows and plays as one. A favorite saved by hand as well outlasts the
 * favorite. A playlist saved with Keep Updated takes the playlist's new tracks
 * and lets go of the ones it loses.
 *
 * With Save Lyrics Offline on, each saved song's lyrics are kept beside it
 * once its file is saved, and they go with the file.
 *
 * A file is saved at the Offline Saves quality of the moment it starts: the
 * original, or a smaller copy Aurral converts. A change of quality leaves the
 * files already on the phone as they are, unless they're saved again; each
 * then plays from its old copy until the new one is whole.
 */

export type SavedKind = "album" | "playlist" | "song";

/** What the album page was opened with, so the Offline screen can reopen it. */
export type SavedAlbumRoute = {
  title: string;
  artistName: string;
  artistMbid: string;
  albumMbid: string;
  coverUrl: string;
  libraryAlbumId: string;
  artistId: string;
};

/**
 * A stored route; before Aurral 3.0 it held `canonicalAlbumId` and
 * `lidarrAlbumId`.
 */
type StoredAlbumRoute = Omit<SavedAlbumRoute, "libraryAlbumId"> & {
  libraryAlbumId?: string;
  canonicalAlbumId?: string;
  lidarrAlbumId?: string;
};

type ItemBase = {
  id: string;
  userId: number;
  savedAt: number;
  /** Favorites keeps it on the phone. */
  favorite?: boolean;
  /**
   * False when only Favorites keeps it. A save from before Favorites kept
   * anything has neither field, and was saved by hand.
   */
  byHand?: boolean;
  /**
   * Its place in Recently Favorited, newest first, as Favorites last read
   * it, so Favorites lists it in that order offline.
   */
  favoriteRank?: number;
};

/**
 * `id` is the album page's `ref`. `tracks` lets the page play offline, and
 * `album`, the library's record when the page had it, draws its card.
 */
export type SavedAlbum = ItemBase & {
  kind: "album";
  route: SavedAlbumRoute;
  tracks: Track[];
  album?: Album;
};

/** `jobs` are the playlist's finished tracks, which are the ones saved. */
export type SavedPlaylist = ItemBase & {
  kind: "playlist";
  playlist: SharedPlaylist;
  jobs: FlowJob[];
  /** Tracks the playlist gains are saved too, and ones it loses go. */
  keepUpdated?: boolean;
};

/** One song saved on its own, as the queue keeps a track. `id` is the track's. */
export type SavedSong = ItemBase & {
  kind: "song";
  track: SavedTrack;
  /** A favorite's row as Favorites read it, which Favorites shows offline. */
  row?: AlbumTrack;
};

export type SavedItem = SavedAlbum | SavedPlaylist | SavedSong;

/** What Favorites keeps on the phone. An account without one keeps nothing. */
export type FavoritesSaveMode = "songs" | "songs-and-albums";

/** A favorite song, as the queue keeps it and as Favorites lists it. */
export type FavoriteSongSave = { track: SavedTrack; row: AlbumTrack };

/** A favorite album, as its page would save it. */
export type FavoriteAlbumSave = {
  ref: string;
  route: SavedAlbumRoute;
  album?: Album;
  /**
   * Null when the album's tracks couldn't be read. An album already saved
   * stays as it is, and one not yet saved waits for a read that works.
   */
  tracks: Track[] | null;
};

export type TrackSave =
  | { kind: "none" }
  /** Saved on its own, and maybe in an album or playlist too. */
  | { kind: "own"; state: SaveState }
  /** On the phone only as part of a saved album or playlist. */
  | { kind: "held"; by: string };

/** The file on the server, which the copy on the phone is made from. */
type FileSource = {
  /** What the original is called on the phone. */
  name: string;
  /** The server's size for it. Zero when it didn't say. */
  bytes: number;
  /** As the player names it, such as "FLAC". */
  format: string | null;
  kbps: number | null;
};

/**
 * A file as one quality keeps it. Its name says which, so a new copy can sit
 * beside the one it replaces.
 */
type FileVersion = {
  name: string;
  /** The size it should come to. Zero when that isn't known. */
  expectedBytes: number;
  /** Saved as Aurral's FLAC copy, for an original the phone can't decode. */
  flacCopy?: true;
  /** Saved as a conversion at this quality. */
  transcode?: TranscodeRequest;
};

/** One audio file, shared by every item that holds its track. */
type SavedFile = FileVersion & {
  streamPath: string;
  source: FileSource;
  /** The size on disk. Null until the file is saved. */
  bytes: number | null;
  /** The server refused or lost the file. Try Again clears it. */
  failed: boolean;
  /**
   * Saved again at the Offline Saves quality. The copy on the phone plays
   * until the new one is whole.
   */
  resave?: true;
  /** Aurral's measurement in LUFS, for levelling the file offline. */
  loudness?: number;
  /**
   * Whether the song's lyrics are kept on the phone, or Aurral had none when
   * last asked. Absent until it's asked, once the file is saved.
   */
  lyrics?: LyricsMark;
};

/** A file as the record keeps it. One saved before files kept a source has none. */
type StoredFile = Omit<SavedFile, "source"> & { source?: FileSource };

type LyricsMark =
  | { found: true; checkedAt: number }
  | { found: false; checkedAt: number; missesInARow: number };

export type SaveState = "saving" | "waiting" | "saved" | "incomplete";

export type SaveProgress = {
  state: SaveState;
  total: number;
  saved: number;
  failed: number;
  bytes: number;
};

export type SaveStatus = SaveProgress & { item: SavedItem };

/** Everything Favorites keeps, as one save. A file two favorites hold counts once. */
export type FavoritesStatus = SaveProgress & { mode: FavoritesSaveMode };

type Snapshot = {
  items: SavedItem[];
  files: Record<string, SavedFile>;
  /** By account id. */
  favorites: Record<string, FavoritesSaveMode>;
  userId: number | null;
  blocked: "session" | "network" | null;
};

const RECORD_VERSION = 1;

/**
 * Files handed at once to iOS's background session or Android's
 * DownloadManager, which carry on while nothing here runs to ask for the
 * next. iOS also delays a download asked for from the background.
 */
const BACKGROUND_BATCH = 100;

/** Each can send Aurral to LRCLIB. */
const LYRICS_LOOKUPS_AT_ONCE = 3;
/** So a backlog isn't a record write per song. */
const LYRICS_MARKS_PER_WRITE = 50;
/** The wait after a failed lookup, doubling with each failure in a row. */
const LYRICS_RETRY_MS = 60_000;
const LYRICS_RETRY_MAX_MS = 30 * 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Days until a song Aurral had none for is asked again, by misses in a row.
 * Aurral answers none when LRCLIB is down too, so the first wait is short.
 */
const LYRICS_RECHECK_DAYS: readonly number[] = [1, 7, 30];

let snapshot: Snapshot = {
  items: [],
  files: {},
  favorites: {},
  userId: null,
  blocked: null,
};
/** The signed-in account's tracks with a file on disk. */
let savedTrackIds = new Set<string>();
/** The name of each of those files, to tell the player which ones changed. */
let savedNames = new Map<string, string>();
let loaded: Promise<void> | null = null;
/** The server whose saves are open. */
let openServerId = FIRST_ACCOUNT_ID;
/** Bumped as another server's saves open, so work begun before lands nowhere. */
let libraryGeneration = 0;
let wired = false;
/** The account named last, applied once the record is read. */
let requestedUserId: number | null = null;
let lastWrite: Promise<void> = Promise.resolve();
let pumping = false;
/** By track id. */
const inFlight = new Map<
  string,
  {
    cancel: () => void;
    cancelled: boolean;
    /** What Android's DownloadManager was told; null for any other downloader. */
    allowMetered: boolean | null;
    /** The file it saves to, which names its quality. */
    name: string;
  }
>();
/** Set while a file waits out a lost connection or a busy server. */
let retryWait: Promise<void> | null = null;
const attempts = new Map<string, number>();
/**
 * Favorites one read left out, by account and item. A favorite goes only
 * when a second read in a row leaves it out too: the pages of a read can
 * shift under a change made elsewhere, and a rescan can hide a file for a
 * moment, and either would otherwise delete a file only to fetch it again.
 */
const unseenFavorites = new Set<string>();
/** Tracks whose lyrics are being asked for or written. */
const lyricsInFlight = new Set<string>();
/** Lyrics lookups the server refused this run, by track id. */
const lyricsAttempts = new Map<string, number>();
const pendingLyricsMarks = new Map<string, LyricsMark>();
let lyricsPumping = false;
/** Bumped when saved lyrics are deleted, so a lookup already out is dropped. */
let lyricsGeneration = 0;
/** Set while lookups wait after a failure. */
let lyricsRetry: ReturnType<typeof setTimeout> | null = null;
/** Failed lookups in a row, which lengthen the wait. */
let lyricsFailures = 0;
/** Save Lyrics Offline as last followed. Null until it's read. */
let lyricsSettingOn: boolean | null = null;
/** Offline Saves as last followed. Null until it's read. */
let followedSaveQuality: TranscodeProfile | null = null;
/** The player's current track, whose file stays until it moves on. */
let playingTrackId: string | null = null;
/** Copies a new one replaced while the player was on them, by track id. */
const retired = new Map<string, FileVersion>();
const listeners = new Set<() => void>();
const refusedListeners = new Set<() => void>();
const fileListeners = new Set<(trackIds: string[]) => void>();

function audioDirectory(): Directory {
  return audioDirectoryOf(openServerId);
}

function audioDirectoryOf(serverId: string): Directory {
  return new Directory(Paths.document, scopedName("saved-offline", serverId));
}

function fileFor(name: string): File {
  return new File(audioDirectory(), name);
}

function itemKey(kind: SavedKind, id: string): string {
  return `${kind}:${id}`;
}

function trackIdsOf(item: SavedItem): string[] {
  if (item.kind === "album") {
    return item.tracks
      .filter((track) => track.streamPath)
      .map((track) => track.id);
  }
  if (item.kind === "playlist") return item.jobs.map((job) => job.id);
  return [item.id];
}

function itemsOf(state: Snapshot): SavedItem[] {
  return state.userId === null
    ? []
    : state.items.filter((item) => item.userId === state.userId);
}

function isByHand(item: SavedItem): boolean {
  return item.byHand !== false;
}

function favoritesModeOf(state: Snapshot): FavoritesSaveMode | null {
  return state.userId === null
    ? null
    : (state.favorites[String(state.userId)] ?? null);
}

function commit(next: Partial<Snapshot>, { persist = true } = {}): void {
  snapshot = { ...snapshot, ...next };
  savedTrackIds = new Set(
    itemsOf(snapshot)
      .flatMap(trackIdsOf)
      .filter((id) => snapshot.files[id]?.bytes != null),
  );
  const before = savedNames;
  savedNames = new Map(
    [...savedTrackIds].map((id) => [id, snapshot.files[id].name]),
  );
  if (persist) write();
  listeners.forEach((listener) => listener());
  const changed = [...new Set([...before.keys(), ...savedNames.keys()])].filter(
    (id) => before.get(id) !== savedNames.get(id),
  );
  if (changed.length > 0) {
    fileListeners.forEach((listener) => listener(changed));
  }
}

function write(): void {
  const record = {
    version: RECORD_VERSION,
    items: snapshot.items,
    files: snapshot.files,
    favorites: snapshot.favorites,
  };
  const serverId = openServerId;
  lastWrite = lastWrite
    .then(() => AppStorage.setSavedOffline(JSON.stringify(record), serverId))
    .catch(() => {});
}

function load(): Promise<void> {
  loaded ??= (async () => {
    await accountsReady();
    openServerId = activeServerId();
    openLyricsFolder(openServerId);
    // A switch back can read a record its last write hasn't reached yet.
    await lastWrite;
    const raw = await AppStorage.getSavedOffline(openServerId);
    const { items, files, favorites } = parseRecord(raw);
    // The account can be named before the record is read, and a restored
    // queue needs to know its saves the moment this settles.
    commit(
      {
        items,
        files: reconcileLyrics(
          reconcile(withFlacCopies(withSources(items, files))),
        ),
        favorites,
        userId: requestedUserId,
      },
      { persist: false },
    );
    write();
    wire();
    // The listener hears only changes, so the setting as read is followed once.
    await playbackSettingsReady();
    followLyricsSetting(getPlaybackSettings().saveLyrics);
    followedSaveQuality ??= getPlaybackSettings().transcoding.offline;
    // Android carries on downloads an earlier run handed it. A file still
    // waiting takes its download back; the rest go. Which copy a file waits
    // for depends on Offline Saves, so that's read first.
    await takeSystemDownloads((destination) =>
      waitingDestinations(snapshot.items).has(destination),
    );
  })();
  return loaded;
}

function wire(): void {
  if (wired) return;
  wired = true;
  onLoudnessMeasured(rememberLoudness);
  onDownloadHoldChange((hold) => {
    if (hold === null) {
      if (snapshot.blocked === "network") resumeSaving();
      else resumeLyrics();
      return;
    }
    // A save going on Wi-Fi doesn't carry on over cellular. The next one
    // finds the hold and waits. DownloadManager holds its own.
    if (hold !== "wifi") return;
    for (const [trackId, download] of [...inFlight]) {
      if (download.allowMetered !== false) cancelSave(trackId);
    }
  });
  // DownloadManager was told whether it may use cellular, so one told
  // otherwise starts again.
  onPlaybackSettingsChange((next) => {
    const allowMetered = !next.wifiOnly;
    for (const [trackId, download] of [...inFlight]) {
      if (download.allowMetered === !allowMetered) cancelSave(trackId);
    }
    followLyricsSetting(next.saveLyrics);
    followSaveQuality(next.transcoding.offline);
  });
}

/**
 * Closes the saves of the server the phone has left, once another account is
 * active. The next read opens the new server's. Downloads stop, and go on when
 * their account is back.
 */
export async function followActiveServer(): Promise<void> {
  if (!loaded) return;
  await loaded.catch(() => {});
  if (openServerId === activeServerId()) return;
  writeLyricsMarks();
  cancelSaves();
  forgetSystemDownloads();
  setPlayingTrack(null);
  libraryGeneration += 1;
  inFlight.clear();
  attempts.clear();
  unseenFavorites.clear();
  lyricsInFlight.clear();
  dropLyricsWork();
  lyricsSettingOn = null;
  followedSaveQuality = null;
  requestedUserId = null;
  loaded = null;
  commit(
    { items: [], files: {}, favorites: {}, userId: null, blocked: null },
    { persist: false },
  );
  await lastWrite;
}

function waitingDestinations(items: SavedItem[]): Set<string> {
  const destinations = new Set<string>();
  for (const id of items.flatMap(trackIdsOf)) {
    // Where its download goes at the quality of the moment. One an earlier
    // run started at another quality isn't taken back.
    const file = snapshot.files[id];
    if (file && (file.bytes === null ? !file.failed : file.resave)) {
      destinations.add(fileFor(wantedVersion(id, file).name).uri);
    }
  }
  return destinations;
}

/**
 * A record from before files kept their source takes it from the save that
 * holds the file.
 */
function withSources(
  items: SavedItem[],
  files: Record<string, StoredFile>,
): Record<string, SavedFile> {
  const sources = new Map<string, FileSource>();
  for (const item of items) {
    for (const [id, file] of Object.entries(filesOf(item))) {
      if (!sources.has(id)) sources.set(id, file.source);
    }
  }
  const result: Record<string, SavedFile> = {};
  for (const [id, file] of Object.entries(files)) {
    const source = file.source ??
      sources.get(id) ?? {
        name: file.name,
        bytes: file.expectedBytes,
        format: null,
        kbps: null,
      };
    result[id] = { ...file, source };
  }
  return result;
}

/**
 * Android saved ALAC originals, which it can't play, before it saved Aurral's
 * FLAC copy. Each is saved again, and reconcile deletes the original.
 */
function withFlacCopies(
  files: Record<string, SavedFile>,
): Record<string, SavedFile> {
  let result = files;
  for (const [id, file] of Object.entries(files)) {
    if (file.flacCopy || file.transcode || !needsFlacCopy(file.source.format)) {
      continue;
    }
    if (result === files) result = { ...files };
    result[id] = {
      ...withVersion(file, flacCopyVersion(id)),
      bytes: null,
      failed: false,
    };
  }
  return result;
}

function filesOf(item: SavedItem): Record<string, SavedFile> {
  if (item.kind === "album") return albumFiles(item.tracks);
  if (item.kind === "playlist") return jobFiles(item.jobs);
  return { [item.track.id]: songFile(item.track) };
}

/**
 * A file the record calls saved but that's gone is saved again. A file left
 * by a download the app didn't see finish is kept when it's whole, and any
 * file the record doesn't know is deleted.
 */
function reconcile(
  files: Record<string, SavedFile>,
): Record<string, SavedFile> {
  const result: Record<string, SavedFile> = {};
  try {
    const directory = audioDirectory();
    directory.create({ intermediates: true, idempotent: true });
    const knownNames = new Set<string>();
    for (const [id, file] of Object.entries(files)) {
      knownNames.add(file.name);
      const onDisk = fileFor(file.name);
      if (file.bytes !== null) {
        result[id] = onDisk.exists ? file : { ...file, bytes: null };
      } else if (
        onDisk.exists &&
        file.expectedBytes > 0 &&
        onDisk.size === file.expectedBytes
      ) {
        result[id] = { ...file, bytes: onDisk.size };
      } else {
        deleteQuietly(onDisk);
        result[id] = file;
      }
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

/**
 * Lyrics the record keeps whose file is gone are asked for again, and any
 * lyrics file the record doesn't know is deleted.
 */
function reconcileLyrics(
  files: Record<string, SavedFile>,
): Record<string, SavedFile> {
  const result: Record<string, SavedFile> = {};
  const known = new Set<string>();
  for (const [id, file] of Object.entries(files)) {
    if (file.lyrics?.found && !lyricsFileExists(id)) {
      result[id] = withoutLyrics(file);
      continue;
    }
    if (file.lyrics?.found) known.add(lyricsFileName(id));
    result[id] = file;
  }
  deleteLyricsFiles(known);
  return result;
}

function withoutLyrics(file: SavedFile): SavedFile {
  const { lyrics: _lyrics, ...rest } = file;
  return rest;
}

export function savedLibraryReady(): Promise<void> {
  return load().catch(() => {});
}

/**
 * The account whose saves are shown and played. Sign-out passes null: the
 * saves stay on the phone, hidden, and a download in progress stops.
 * Resolves once the account's saves are in place.
 */
export function setSavedLibraryUser(userId: number | null): Promise<void> {
  requestedUserId = userId;
  return load().then(() => {
    if (requestedUserId !== userId) return;
    if (snapshot.userId !== userId) {
      commit({ userId, blocked: null }, { persist: false });
      const held = new Set(itemsOf(snapshot).flatMap(trackIdsOf));
      for (const trackId of inFlight.keys()) {
        if (!held.has(trackId)) cancelSave(trackId);
      }
    }
    // An earlier run's downloads for another account would go on with its
    // token.
    const waiting = waitingDestinations(itemsOf(snapshot));
    forgetSystemDownloads((destination) => waiting.has(destination));
    void saveWaitingFiles();
    resumeLyrics();
  });
}

/** Saving stopped on a refused session can go on: the token has changed. */
export function resumeSaving(): void {
  if (snapshot.blocked !== null) commit({ blocked: null }, { persist: false });
  void saveWaitingFiles();
  resumeLyrics();
}

/** Hear about the server refusing the session mid-save. Returns unsubscribe. */
export function onSaveRefused(listener: () => void): () => void {
  refusedListeners.add(listener);
  return function unsubscribe(): void {
    refusedListeners.delete(listener);
  };
}

/**
 * The path of a saved track's file, for the player to use in place of its
 * stream. Null unless the signed-in account saved the track and the file is
 * on disk.
 */
export function savedFilePath(trackId: string): string | null {
  if (!savedTrackIds.has(trackId)) return null;
  const file = snapshot.files[trackId];
  if (!file) return null;
  // The app's folder can move on an update, so the path is built fresh
  // rather than stored.
  return enginePath(fileFor(file.name));
}

/** Whether the signed-in account has this item saved, in any state. */
export function hasSaved(kind: SavedKind, id: string): boolean {
  return itemsOf(snapshot).some((item) => item.kind === kind && item.id === id);
}

/**
 * Null unless the signed-in account saved the track and its lyrics are on the
 * phone. A file that can't be read is deleted and its lyrics asked for again.
 */
export async function savedLyrics(trackId: string): Promise<Lyrics | null> {
  await savedLibraryReady();
  if (!savedTrackIds.has(trackId) || !lyricsMarkOf(trackId)?.found) {
    return null;
  }
  const lyrics = await readLyricsFile(trackId);
  if (!lyrics && lyricsMarkOf(trackId)?.found) forgetLyricsOf(trackId);
  return lyrics;
}

function forgetLyricsOf(trackId: string): void {
  pendingLyricsMarks.delete(trackId);
  deleteLyricsFile(trackId);
  const file = snapshot.files[trackId];
  if (file?.lyrics) {
    commit({ files: { ...snapshot.files, [trackId]: withoutLyrics(file) } });
  }
  void saveWaitingLyrics();
}

/**
 * Keeps lyrics the player had from Aurral for a saved track, in place of the
 * phone's copy or its none. Does nothing with Save Lyrics Offline off.
 */
export function rememberLyrics(trackId: string, lyrics: Lyrics): void {
  if (!getPlaybackSettings().saveLyrics || !savedTrackIds.has(trackId)) return;
  if (lyricsInFlight.has(trackId)) return;
  lyricsInFlight.add(trackId);
  keepLyrics(trackId, lyrics, lyricsGeneration)
    .then((mark) => {
      // A copy replaced needs no new mark.
      if (!mark || lyricsMarkOf(trackId)?.found) return;
      pendingLyricsMarks.set(trackId, mark);
      writeLyricsMarks();
    })
    .catch(() => {})
    .finally(() => lyricsInFlight.delete(trackId));
}

/** Undefined until Aurral has measured the file. */
export function savedLoudness(trackId: string): number | undefined {
  return snapshot.files[trackId]?.loudness;
}

/**
 * Online, any track can play; offline, only one the signed-in account saved
 * or one fetched ahead of the queue.
 */
export function canPlayNow(trackId: string): boolean {
  return (
    !isOffline() ||
    savedFilePath(trackId) !== null ||
    cachedFilePath(trackId) !== null
  );
}

function albumFiles(tracks: Track[]): Record<string, SavedFile> {
  const files: Record<string, SavedFile> = {};
  for (const track of tracks) {
    if (!track.streamPath) continue;
    files[track.id] = newFile(track.id, track.streamPath, {
      extension: track.streamFormat,
      format: track.quality,
      bytes: track.size,
      kbps: track.bitrateKbps,
    });
  }
  return files;
}

function jobFiles(jobs: FlowJob[]): Record<string, SavedFile> {
  const files: Record<string, SavedFile> = {};
  for (const job of jobs) {
    files[job.id] = newFile(job.id, getFlowStreamPath(job.id), {
      extension: job.streamFormat,
      format: job.qualityFormat,
      kbps: job.qualityBitrateKbps,
    });
  }
  return files;
}

function songFile(track: SavedTrack): SavedFile {
  return newFile(track.id, track.streamPath, {
    format: track.audioFormat,
    kbps: track.bitrateKbps,
  });
}

/** `format` is a scanner's codec name or a label the player gave. */
function newFile(
  id: string,
  streamPath: string,
  original: {
    extension?: string | null;
    format?: string | null;
    bytes?: number;
    kbps?: number | null;
  },
): SavedFile {
  const { extension, format, bytes = 0, kbps } = original;
  const source: FileSource = {
    name: fileName(id, extension, format),
    bytes: bytes > 0 ? bytes : 0,
    format: audioFormatLabel(format, extension),
    kbps: kbps && kbps > 0 ? kbps : null,
  };
  // Settled again when its download starts, as Offline Saves may change.
  const version = versionFor(id, source, offlineQuality());
  return { streamPath, source, bytes: null, failed: false, ...version };
}

function offlineQuality(): TranscodeProfile {
  return getPlaybackSettings().transcoding.offline;
}

/** The copy of a file that this quality keeps. */
function versionFor(
  id: string,
  source: FileSource,
  quality: TranscodeProfile,
): FileVersion {
  const transcode = saveTranscodeFor(quality, {
    audioFormat: source.format,
    bitrateKbps: source.kbps,
  });
  if (transcode) {
    return {
      name: fileName(
        `${id}_${transcodeKey(transcode)}`,
        TRANSCODE_OUTPUT[transcode.format].extension,
        null,
      ),
      expectedBytes: 0,
      transcode,
    };
  }
  if (needsFlacCopy(source.format)) return flacCopyVersion(id);
  return { name: source.name, expectedBytes: source.bytes };
}

/** The original's size says nothing about the copy's. */
function flacCopyVersion(id: string): FileVersion {
  return { name: fileName(id, "flac", null), expectedBytes: 0, flacCopy: true };
}

/** The copy of a file that Offline Saves keeps now. */
function wantedVersion(id: string, file: SavedFile): FileVersion {
  return versionFor(id, file.source, offlineQuality());
}

/** The file as it is in `version`, not saved again. */
function withVersion(file: SavedFile, version: FileVersion): SavedFile {
  const {
    flacCopy: _flacCopy,
    transcode: _transcode,
    ...rest
  } = withoutResave(file);
  return {
    ...rest,
    name: version.name,
    expectedBytes: version.expectedBytes,
    ...(version.flacCopy ? { flacCopy: true } : {}),
    ...(version.transcode ? { transcode: version.transcode } : {}),
  };
}

function withoutResave(file: SavedFile): SavedFile {
  const { resave: _resave, ...rest } = file;
  return rest;
}

function albumItem(
  userId: number,
  input: {
    ref: string;
    route: SavedAlbumRoute;
    tracks: Track[];
    album?: Album;
  },
): SavedAlbum {
  return {
    kind: "album",
    id: input.ref,
    userId,
    savedAt: Date.now(),
    route: input.route,
    tracks: input.tracks.filter((track) => track.streamPath),
    ...(input.album ? { album: input.album } : {}),
  };
}

export function saveAlbum(input: {
  ref: string;
  route: SavedAlbumRoute;
  tracks: Track[];
  album?: Album;
}): void {
  add((userId) => albumItem(userId, input), albumFiles(input.tracks));
}

/**
 * Only finished tracks are saved. A saved-for-later one streams a 30-second
 * clip from elsewhere, and the rest have no file yet. With `keepUpdated`, the
 * save follows the playlist through refreshSavedPlaylist.
 */
export function savePlaylist(
  input: { playlist: SharedPlaylist; jobs: FlowJob[] },
  { keepUpdated = false } = {},
): void {
  const jobs = input.jobs.filter((job) => job.status === "done");
  add(
    (userId) => ({
      kind: "playlist",
      id: input.playlist.id,
      userId,
      savedAt: Date.now(),
      playlist: input.playlist,
      jobs,
      ...(keepUpdated ? { keepUpdated } : {}),
    }),
    jobFiles(jobs),
  );
}

/** A queued track carries all a saved song needs. A preview clip has no file. */
export function saveSong(track: PlayerTrack): void {
  const saved = toSavedTrack(track);
  if (!saved) return;
  add(
    (userId) => ({
      kind: "song",
      id: saved.id,
      userId,
      savedAt: Date.now(),
      track: saved,
    }),
    { [saved.id]: songFile(saved) },
  );
}

function add(
  build: (userId: number) => SavedItem,
  files: Record<string, SavedFile>,
): void {
  void load().then(() => {
    const userId = snapshot.userId;
    if (userId === null) return;
    const built = build(userId);
    const key = itemKey(built.kind, built.id);
    const existing = snapshot.items.find(
      (other) =>
        other.userId === userId && itemKey(other.kind, other.id) === key,
    );
    // Saved by hand, a favorite outlasts its favorite.
    const item: SavedItem = existing?.favorite
      ? ({
          ...built,
          favorite: true,
          favoriteRank: existing.favoriteRank,
          ...(existing.kind === "song" && existing.row
            ? { row: existing.row }
            : {}),
        } as SavedItem)
      : built;
    const items = [
      ...snapshot.items.filter((other) => other !== existing),
      item,
    ];
    // A file already on the phone stays as it is. One that failed, or never
    // finished, starts over.
    const merged = { ...snapshot.files };
    for (const [id, file] of Object.entries(files)) {
      const known = merged[id];
      if (known?.bytes == null) {
        // Lyrics stay with the song while its audio is fetched again.
        merged[id] = known?.lyrics ? { ...file, lyrics: known.lyrics } : file;
      }
      attempts.delete(id);
    }
    commit({ items, files: dropUnheldFiles(items, merged) });
    void saveWaitingFiles();
  });
}

/** From disk and the record, as when an item is saved again with fewer tracks. */
function dropUnheldFiles(
  items: SavedItem[],
  files: Record<string, SavedFile>,
): Record<string, SavedFile> {
  const held = new Set(items.flatMap(trackIdsOf));
  const result: Record<string, SavedFile> = {};
  const dropped = new Set<string>();
  for (const [id, file] of Object.entries(files)) {
    if (held.has(id)) {
      result[id] = file;
      continue;
    }
    cancelSave(id);
    const destination = fileFor(file.name);
    dropped.add(destination.uri);
    deleteQuietly(destination);
    if (file.resave) dropped.add(fileFor(wantedVersion(id, file).name).uri);
    deleteRetired(id);
    deleteLyricsFile(id);
    attempts.delete(id);
    lyricsAttempts.delete(id);
    pendingLyricsMarks.delete(id);
  }
  if (dropped.size > 0) {
    forgetSystemDownloads((destination) => !dropped.has(destination));
  }
  return result;
}

/**
 * Give saved songs that have no cover the ones found for their albums, by
 * album MBID. A song keeps the cover's URL so it's known with no connection.
 */
export function rememberSongCovers(covers: Map<string, string>): void {
  if (covers.size === 0) return;
  void load().then(() => {
    let changed = false;
    const items = snapshot.items.map((item) => {
      if (item.kind !== "song" || item.track.artwork) return item;
      const cover = item.track.albumMbid
        ? covers.get(item.track.albumMbid)
        : undefined;
      if (!cover) return item;
      changed = true;
      return { ...item, track: { ...item.track, artwork: cover } };
    });
    if (changed) commit({ items });
  });
}

/** Delete a saved item. Files another saved item still holds stay. */
export function removeSaved(kind: SavedKind, id: string): Promise<void> {
  return load().then(() => {
    const key = itemKey(kind, id);
    const removed = itemsOf(snapshot).find(
      (item) => itemKey(item.kind, item.id) === key,
    );
    if (!removed) return;
    const items = snapshot.items.filter((item) => item !== removed);
    commit({ items, files: dropUnheldFiles(items, snapshot.files) });
  });
}

/** Try the files the server refused or lost once more. */
export function retrySaved(kind: SavedKind, id: string): void {
  void load().then(() => {
    const item = itemsOf(snapshot).find(
      (entry) => entry.kind === kind && entry.id === id,
    );
    if (!item) return;
    const files = { ...snapshot.files };
    for (const trackId of trackIdsOf(item)) {
      const file = files[trackId];
      if (file?.failed) files[trackId] = { ...file, failed: false };
      attempts.delete(trackId);
      lyricsAttempts.delete(trackId);
    }
    commit({ files, blocked: null });
    void saveWaitingFiles();
    resumeLyrics();
  });
}

export function setKeepUpdated(playlistId: string, keepUpdated: boolean): void {
  void load().then(() => {
    const item = itemsOf(snapshot).find(
      (entry) => entry.kind === "playlist" && entry.id === playlistId,
    );
    if (item?.kind !== "playlist" || !!item.keepUpdated === keepUpdated) {
      return;
    }
    const { keepUpdated: _was, ...rest } = item;
    const updated: SavedPlaylist = keepUpdated
      ? { ...rest, keepUpdated }
      : rest;
    commit({
      items: snapshot.items.map((entry) => (entry === item ? updated : entry)),
    });
  });
}

/**
 * Brings a Keep Updated playlist's save in line with the playlist: finished
 * tracks it gained are saved, and ones it lost go. A saved track keeps its
 * file while it stays in the playlist, even if the server works on it again.
 * Any other save is left alone.
 */
export function refreshSavedPlaylist(input: {
  id: string;
  jobs: FlowJob[];
  playlist?: SharedPlaylist;
}): Promise<void> {
  return load().then(() => {
    const item = itemsOf(snapshot).find(
      (entry) => entry.kind === "playlist" && entry.id === input.id,
    );
    if (item?.kind !== "playlist" || !item.keepUpdated) return;
    const savedJobs = new Map(item.jobs.map((job) => [job.id, job]));
    const jobs = input.jobs.flatMap((job) => {
      if (job.status === "done") return [job];
      const saved = savedJobs.get(job.id);
      return saved ? [saved] : [];
    });
    const playlist = input.playlist ?? item.playlist;
    if (
      sameIds(jobs, item.jobs) &&
      JSON.stringify(playlist) === JSON.stringify(item.playlist)
    ) {
      return;
    }
    const updated: SavedPlaylist = { ...item, playlist, jobs };
    const items = snapshot.items.map((entry) =>
      entry === item ? updated : entry,
    );
    const files = withNewFiles(snapshot.files, jobFiles(jobs));
    commit({ items, files: dropUnheldFiles(items, files) });
    void saveWaitingFiles();
  });
}

function sameIds(a: { id: string }[], b: { id: string }[]): boolean {
  return a.length === b.length && a.every((entry, i) => entry.id === b[i].id);
}

/**
 * Files a follow-up save brings, added to the record. One already known
 * stays as it is, even one that failed: Try Again restarts that.
 */
function withNewFiles(
  current: Record<string, SavedFile>,
  added: Record<string, SavedFile>,
): Record<string, SavedFile> {
  let files = current;
  for (const [id, file] of Object.entries(added)) {
    if (current[id]) continue;
    if (files === current) files = { ...current };
    files[id] = file;
  }
  return files;
}

/**
 * Turns Favorites' saving on, off or between songs and songs and albums, for
 * the signed-in account. What it no longer keeps leaves the phone, unless it
 * was saved by hand too. applyFavorites brings in what it now keeps.
 */
export function setFavoritesSave(
  mode: FavoritesSaveMode | null,
): Promise<void> {
  return load().then(() => {
    const userId = snapshot.userId;
    if (userId === null || favoritesModeOf(snapshot) === mode) return;
    unseenFavorites.clear();
    const favorites = { ...snapshot.favorites };
    if (mode) favorites[String(userId)] = mode;
    else delete favorites[String(userId)];
    const keeps = (item: SavedItem) =>
      item.kind === "song"
        ? mode !== null
        : item.kind === "album" && mode === "songs-and-albums";
    const items = snapshot.items.flatMap((item) =>
      item.userId === userId && item.favorite && !keeps(item)
        ? letGoOfFavorite(item)
        : [item],
    );
    commit({ favorites, items, files: dropUnheldFiles(items, snapshot.files) });
  });
}

/** An item Favorites no longer keeps: kept if saved by hand, else dropped. */
function letGoOfFavorite(item: SavedItem): SavedItem[] {
  if (!isByHand(item)) return [];
  const {
    favorite: _favorite,
    byHand: _byHand,
    favoriteRank: _favoriteRank,
    ...rest
  } = item;
  if (rest.kind === "song") {
    const { row: _row, ...song } = rest;
    return [song];
  }
  return [rest as SavedItem];
}

/**
 * Sets the signed-in account's favorites on the phone to exactly these, as
 * far as Favorites' mode reaches. Pass only a full read, newest favorite
 * first: a favorite left out is let go of.
 */
export function applyFavorites(input: {
  songs: FavoriteSongSave[];
  albums: FavoriteAlbumSave[];
}): Promise<void> {
  return load().then(() => {
    const userId = snapshot.userId;
    const mode = favoritesModeOf(snapshot);
    if (userId === null || mode === null) return;
    type Want =
      | { kind: "song"; rank: number; song: FavoriteSongSave }
      | { kind: "album"; rank: number; album: FavoriteAlbumSave };
    const wanted = new Map<string, Want>();
    input.songs.forEach((song, rank) => {
      wanted.set(itemKey("song", song.track.id), { kind: "song", rank, song });
    });
    if (mode === "songs-and-albums") {
      input.albums.forEach((album, rank) => {
        // An album with no file left to play isn't kept.
        if (album.tracks && albumTracksOf(album.tracks).length === 0) return;
        wanted.set(itemKey("album", album.ref), { kind: "album", rank, album });
      });
    }

    let changed = false;
    let files = snapshot.files;
    const found = new Set<string>();
    const items = snapshot.items.flatMap((item): SavedItem[] => {
      if (item.userId !== userId || item.kind === "playlist") return [item];
      const key = itemKey(item.kind, item.id);
      const want = wanted.get(key);
      const unseenKey = `${userId}:${key}`;
      if (!want) {
        if (!item.favorite) return [item];
        if (!unseenFavorites.has(unseenKey)) {
          unseenFavorites.add(unseenKey);
          return [item];
        }
        unseenFavorites.delete(unseenKey);
        changed = true;
        return letGoOfFavorite(item);
      }
      unseenFavorites.delete(unseenKey);
      found.add(key);
      let next: SavedItem = item;
      // An album only Favorites keeps follows the album's tracks.
      if (next.kind === "album" && want.kind === "album" && !isByHand(next)) {
        const tracks = want.album.tracks;
        if (tracks && !sameIds(albumTracksOf(tracks), next.tracks)) {
          files = withNewFiles(files, albumFiles(tracks));
          next = {
            ...albumItem(userId, { ...want.album, tracks }),
            savedAt: next.savedAt,
            byHand: false,
          };
        }
      }
      if (
        next.kind === "song" &&
        want.kind === "song" &&
        JSON.stringify(next.row) !== JSON.stringify(want.song.row)
      ) {
        next = { ...next, row: want.song.row };
      }
      if (!next.favorite || next.favoriteRank !== want.rank) {
        next = { ...next, favorite: true, favoriteRank: want.rank };
      }
      if (next !== item) changed = true;
      return [next];
    });

    for (const [key, want] of wanted) {
      if (found.has(key)) continue;
      const favorite = {
        favorite: true,
        byHand: false,
        favoriteRank: want.rank,
      };
      if (want.kind === "album") {
        const { tracks } = want.album;
        if (!tracks) continue;
        items.push({
          ...albumItem(userId, { ...want.album, tracks }),
          ...favorite,
        });
        files = withNewFiles(files, albumFiles(tracks));
      } else {
        const { track, row } = want.song;
        items.push({
          kind: "song",
          id: track.id,
          userId,
          savedAt: Date.now(),
          track,
          row,
          ...favorite,
        });
        files = withNewFiles(files, { [track.id]: songFile(track) });
      }
      changed = true;
    }

    if (!changed) return;
    commit({ items, files: dropUnheldFiles(items, files) });
    void saveWaitingFiles();
  });
}

function albumTracksOf(tracks: Track[]): Track[] {
  return tracks.filter((track) => track.streamPath);
}

/** Try the files Favorites keeps that the server refused or lost once more. */
export function retryFavorites(): void {
  void load().then(() => {
    const files = { ...snapshot.files };
    for (const item of itemsOf(snapshot)) {
      if (!item.favorite) continue;
      for (const trackId of trackIdsOf(item)) {
        const file = files[trackId];
        if (file?.failed) files[trackId] = { ...file, failed: false };
        attempts.delete(trackId);
        lyricsAttempts.delete(trackId);
      }
    }
    commit({ files, blocked: null });
    void saveWaitingFiles();
    resumeLyrics();
  });
}

/** Before a delete, so it can't reach the saves of a server just left. */
function openActiveServer(): Promise<void> {
  return followActiveServer().then(load);
}

/** Delete one user's saves on the active server. Files another user holds stay. */
export function forgetSavesOf(userId: number): Promise<void> {
  return openActiveServer().then(() => {
    const items = snapshot.items.filter((item) => item.userId !== userId);
    const { [String(userId)]: _mode, ...favorites } = snapshot.favorites;
    commit({ items, favorites, files: dropUnheldFiles(items, snapshot.files) });
    return lastWrite;
  });
}

/** Delete the saves of a server that isn't open, files and record. */
export async function forgetSavesOfServer(serverId: string): Promise<void> {
  await lastWrite;
  try {
    const directory = audioDirectoryOf(serverId);
    if (directory.exists) directory.delete();
  } catch {}
  deleteLyricsFolder(serverId);
  await AppStorage.deleteSavedOffline(serverId);
}

/**
 * Delete every user's saves on the active server, files and record. Removing its
 * last account and the 30-day reset call this.
 */
export function forgetSavedLibrary(): Promise<void> {
  return openActiveServer()
    .catch(() => {})
    .then(() => {
      cancelSaves();
      forgetSystemDownloads();
      retired.clear();
      attempts.clear();
      unseenFavorites.clear();
      forgetLyrics();
      try {
        const directory = audioDirectory();
        if (directory.exists) directory.delete();
      } catch {}
      commit(
        { items: [], files: {}, favorites: {}, blocked: null },
        { persist: false },
      );
      const serverId = openServerId;
      lastWrite = lastWrite
        .then(() => AppStorage.deleteSavedOffline(serverId))
        .catch(() => {});
      return lastWrite;
    });
}

function cancelSave(trackId: string): void {
  const download = inFlight.get(trackId);
  if (!download) return;
  download.cancelled = true;
  download.cancel();
}

function cancelSaves(): void {
  for (const trackId of [...inFlight.keys()]) cancelSave(trackId);
}

/** Files not yet on the phone, then ones saved again once none is left. */
function nextToSave(): [string, SavedFile] | null {
  const items = itemsOf(snapshot);
  for (const item of items) {
    for (const id of trackIdsOf(item)) {
      const file = snapshot.files[id];
      if (file && file.bytes === null && !file.failed && !inFlight.has(id)) {
        return [id, file];
      }
    }
  }
  for (const item of items) {
    for (const id of trackIdsOf(item)) {
      const file = snapshot.files[id];
      if (
        file?.resave &&
        file.bytes !== null &&
        !inFlight.has(id) &&
        wantedVersion(id, file).name !== file.name
      ) {
        return [id, file];
      }
    }
  }
  return null;
}

/** The system's downloaders take a batch; Pocket's own, one at a time. */
function filesAtOnce(): number {
  if (isGatewayRunning()) return 1;
  return IS_IOS || systemDownloadsAvailable() ? BACKGROUND_BATCH : 1;
}

type SaveTask = {
  downloadAsync(): Promise<File | null>;
  cancel(): void;
  release(): void;
};

/** `allowMetered` is null unless Android's DownloadManager has the file. */
function createSaveTask(
  trackId: string,
  url: string,
  destination: File,
): { task: SaveTask; allowMetered: boolean | null } {
  const headers = customHeadersFor(url);
  if (IS_ANDROID && !isGatewayRunning() && systemDownloadsAvailable()) {
    // Away from Wi-Fi the system holds the download, even with Pocket
    // stopped.
    const allowMetered = !getPlaybackSettings().wifiOnly;
    const task = createSystemDownloadTask(url, destination, {
      headers,
      title: titleOf(trackId),
      allowMetered,
    });
    return { task, allowMetered };
  }
  // An earlier run's system download would fetch the same file again.
  forgetSystemDownloads((wanted) => wanted !== destination.uri);
  // The gateway's loopback port answers only while Pocket runs, and the
  // system's downloaders carry on after it stops.
  const task = isGatewayRunning()
    ? File.createDownloadTask(url, destination, {
        headers,
        sessionType: "foreground",
      })
    : File.createDownloadTask(url, destination, {
        headers,
        // iOS keeps a background wake going until the task is released.
        deferBackgroundSessionCompletion: true,
      });
  return { task, allowMetered: null };
}

/** For the system's download notification. */
function titleOf(trackId: string): string | null {
  for (const item of itemsOf(snapshot)) {
    if (item.kind === "album") {
      const track = item.tracks.find((entry) => entry.id === trackId);
      if (track) return track.title || track.trackName;
    } else if (item.kind === "playlist") {
      const job = item.jobs.find((entry) => entry.id === trackId);
      if (job) return job.trackName;
    } else if (item.id === trackId) {
      return item.track.title;
    }
  }
  return null;
}

/** Starts downloads in the order the items were saved. */
async function saveWaitingFiles(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    await load();
    await downloadHoldKnown();
    while (
      inFlight.size < filesAtOnce() &&
      retryWait === null &&
      snapshot.blocked === null &&
      snapshot.userId !== null
    ) {
      const next = nextToSave();
      if (!next) break;
      void saveFile(...next).catch(() => {});
      // Neither in flight nor blocked means saveFile threw before it started,
      // and asking for the same file again would throw again.
      if (!inFlight.has(next[0]) && snapshot.blocked === null) break;
    }
  } catch {
  } finally {
    pumping = false;
  }
  // A new save or a finished file can have lyrics to ask for.
  void saveWaitingLyrics();
}

function urlFor(streamPath: string, version: FileVersion): string | null {
  if (version.transcode) return transcodedUrl(streamPath, version.transcode);
  return version.flacCopy
    ? flacCopyUrl(streamPath)
    : buildAuthenticatedUrl(streamPath);
}

/** Either stops every save or puts this file in flight before its first await. */
async function saveFile(trackId: string, file: SavedFile): Promise<void> {
  if (downloadHold() !== null) {
    commit({ blocked: "network" }, { persist: false });
    return;
  }
  const version = wantedVersion(trackId, file);
  const url = urlFor(file.streamPath, version);
  if (!url) {
    commit({ blocked: "session" }, { persist: false });
    return;
  }
  // A file still to come takes the quality of the moment it starts.
  if (file.bytes === null && version.name !== file.name) {
    replaceFile(trackId, withVersion(file, version));
  }

  const startGeneration = libraryGeneration;
  const destination = fileFor(version.name);
  const download = {
    cancel: () => {},
    cancelled: false,
    allowMetered: null as boolean | null,
    name: version.name,
  };
  inFlight.set(trackId, download);
  let task: SaveTask | null = null;
  try {
    deleteQuietly(destination);
    const created = createSaveTask(trackId, url, destination);
    task = created.task;
    download.allowMetered = created.allowMetered;
    download.cancel = task.cancel.bind(task);
    const saved = await task.downloadAsync();
    // With another server's saves open, the file waits whole for its own.
    if (!saved || startGeneration !== libraryGeneration) return;
    // A cancel can land after the file is whole, as when a batch finished
    // with the phone locked. The file goes only if no save still wants it.
    const current = snapshot.files[trackId];
    const replaces = current?.bytes != null && current.name !== version.name;
    if (!current || (current.bytes !== null && !(current.resave && replaces))) {
      if (current?.name !== version.name) deleteQuietly(destination);
      return;
    }
    attempts.delete(trackId);
    replaceFile(trackId, {
      ...withVersion(current, version),
      bytes: saved.size || version.expectedBytes,
      failed: false,
    });
    if (replaces) retire(trackId, current);
    if (
      levelingChoice(getPlaybackSettings()) &&
      snapshot.files[trackId]?.loudness === undefined
    ) {
      measureSavedFile(file.streamPath);
    }
  } catch (error) {
    // Pocket's own downloader on Android writes straight into the
    // destination, as does a move in from DownloadManager, so a failure can
    // leave part of the file behind. A copy saved again goes to a name of its
    // own, so the one it replaces is never the destination.
    deleteQuietly(destination);
    if (download.cancelled) return;
    await afterFailure(trackId, url, httpStatusOf(error));
  } finally {
    if (inFlight.get(trackId) === download) inFlight.delete(trackId);
    // Releasing the task ends an iOS background wake, so the next files are
    // handed over and this one recorded first.
    void saveWaitingFiles()
      .then(() => lastWrite)
      .finally(() => {
        try {
          task?.release();
        } catch {}
      });
  }
}

async function afterFailure(
  trackId: string,
  url: string,
  status: number | null,
): Promise<void> {
  // A lost connection or a busy server gets another go. An answer the server
  // means, such as a missing file, sticks until Try Again.
  const transient = status === null || status === 429 || status >= 500;
  // An outage fails every download going at once. One file spends a try and
  // waits; the rest wait with it.
  if (transient && retryWait) {
    await retryWait;
    return;
  }
  // Refused with the file that stopped every save, or asked for with a token
  // that has since changed: it goes again with the new one without spending
  // a try.
  if (status === 401) {
    const file = snapshot.files[trackId];
    if (
      snapshot.blocked === "session" ||
      (file && urlFor(file.streamPath, wantedVersion(trackId, file)) !== url)
    ) {
      return;
    }
  }

  const tries = (attempts.get(trackId) ?? 0) + 1;
  attempts.set(trackId, tries);

  if (status === null && isOffline()) {
    commit({ blocked: "network" }, { persist: false });
    return;
  }
  // A refused session stops every save until the token changes, then this
  // file goes again with a fresh URL.
  if (status === 401 && tries < MAX_ATTEMPTS) {
    commit({ blocked: "session" }, { persist: false });
    refusedListeners.forEach((listener) => listener());
    return;
  }
  if (transient && tries < MAX_ATTEMPTS) {
    retryWait = new Promise<void>((resolve) =>
      setTimeout(resolve, RETRY_DELAY_MS),
    ).then(() => {
      retryWait = null;
    });
    await retryWait;
    return;
  }
  const file = snapshot.files[trackId];
  if (file?.bytes == null) {
    setFile(trackId, { failed: true });
    return;
  }
  // A copy that can't be saved again leaves the one on the phone as it is.
  attempts.delete(trackId);
  if (file.resave) replaceFile(trackId, withoutResave(file));
}

/**
 * The copy a new one replaced. The player's current track keeps it until the
 * player moves on: deleting a file mid-play breaks a seek.
 */
function retire(trackId: string, old: FileVersion): void {
  deleteRetired(trackId);
  if (trackId === playingTrackId) {
    retired.set(trackId, {
      name: old.name,
      expectedBytes: old.expectedBytes,
      ...(old.transcode ? { transcode: old.transcode } : {}),
    });
    return;
  }
  deleteQuietly(fileFor(old.name));
}

function deleteRetired(trackId: string): void {
  const old = retired.get(trackId);
  if (!old) return;
  retired.delete(trackId);
  // Removed and saved again, the track can be back at that copy.
  if (snapshot.files[trackId]?.name !== old.name) {
    deleteQuietly(fileFor(old.name));
  }
}

/**
 * The player's current track. A copy replaced while it plays stays until the
 * player moves on to another track.
 */
export function setPlayingTrack(trackId: string | null): void {
  playingTrackId = trackId;
  const moved = [...retired.keys()].filter((id) => id !== trackId);
  moved.forEach(deleteRetired);
  // The player's entry for the track it left still names the old copy.
  if (moved.length > 0) {
    fileListeners.forEach((listener) => listener(moved));
  }
}

/** Hear which tracks' saved files came, went or changed. Returns unsubscribe. */
export function onSavedFilesChange(
  listener: (trackIds: string[]) => void,
): () => void {
  fileListeners.add(listener);
  return function unsubscribe(): void {
    fileListeners.delete(listener);
  };
}

/**
 * The quality a saved copy was converted to, for the file the player is on.
 * Undefined for the original, the FLAC copy, or a path that isn't saved.
 */
export function savedTranscode(
  trackId: string,
  path?: string,
): TranscodeRequest | undefined {
  const file = snapshot.files[trackId];
  if (!file || !savedTrackIds.has(trackId)) return undefined;
  if (path === undefined || path === enginePath(fileFor(file.name))) {
    return file.transcode;
  }
  const old = retired.get(trackId);
  return old && path === enginePath(fileFor(old.name))
    ? old.transcode
    : undefined;
}

/** Whether `path` is the track's saved file, or the copy one replaced. */
export function isSavedFilePath(trackId: string, path: string): boolean {
  const file = snapshot.files[trackId];
  if (!file || !savedTrackIds.has(trackId)) return false;
  const old = retired.get(trackId);
  return (
    path === enginePath(fileFor(file.name)) ||
    (old !== undefined && path === enginePath(fileFor(old.name)))
  );
}

/** Follows a change of Offline Saves: nothing is saved again until asked. */
function followSaveQuality(quality: TranscodeProfile): void {
  const was = followedSaveQuality;
  if (was === null || saveQualityKey(was) === saveQualityKey(quality)) return;
  followedSaveQuality = quality;
  let files: Record<string, SavedFile> | null = null;
  for (const [id, file] of Object.entries(snapshot.files)) {
    if (!file.resave) continue;
    files ??= { ...snapshot.files };
    files[id] = withoutResave(file);
  }
  if (files) commit({ files });
  // A file saving again stops with the rest. One not yet on the phone starts
  // again at the new quality.
  for (const [trackId, download] of [...inFlight]) {
    const file = snapshot.files[trackId];
    if (
      file &&
      (file.bytes !== null ||
        download.name !== wantedVersion(trackId, file).name)
    ) {
      cancelSave(trackId);
    }
  }
}

function savedAtOtherQuality(): string[] {
  const ids = new Set(itemsOf(snapshot).flatMap(trackIdsOf));
  return [...ids].filter((id) => {
    const file = snapshot.files[id];
    return file?.bytes != null && wantedVersion(id, file).name !== file.name;
  });
}

/**
 * How many songs the signed-in account has on the phone at another quality
 * than Offline Saves keeps now.
 */
export async function countSavedAtOtherQuality(): Promise<number> {
  await Promise.all([savedLibraryReady(), playbackSettingsReady()]);
  return savedAtOtherQuality().length;
}

/**
 * Saves the signed-in account's songs again at the Offline Saves quality,
 * after any new saves. Each plays from its copy until the new one is whole.
 */
export function saveAgainAtCurrentQuality(): Promise<void> {
  return Promise.all([load(), playbackSettingsReady()]).then(() => {
    const ids = savedAtOtherQuality();
    if (ids.length === 0) return;
    const files = { ...snapshot.files };
    for (const id of ids) {
      files[id] = { ...files[id], resave: true };
      attempts.delete(id);
    }
    commit({ files });
    void saveWaitingFiles();
  });
}

/** Starts a request in the background; a failure leaves the file unmeasured. */
function measureSavedFile(streamPath: string): void {
  const known = knownLoudness(streamPath);
  if (known !== undefined) {
    if (known !== null) rememberLoudness(streamPath, known);
    return;
  }
  const startGeneration = libraryGeneration;
  getStreamLoudness(streamPath).then(
    (lufs) => {
      if (lufs !== null && startGeneration === libraryGeneration) {
        rememberLoudness(streamPath, lufs);
      }
    },
    () => {},
  );
}

function rememberLoudness(streamPath: string, lufs: number): void {
  let files: Record<string, SavedFile> | null = null;
  for (const [id, file] of Object.entries(snapshot.files)) {
    if (file.streamPath !== streamPath || file.loudness === lufs) continue;
    files ??= { ...snapshot.files };
    files[id] = { ...file, loudness: lufs };
  }
  if (files) commit({ files });
}

/**
 * What the player asks the server for a saved track, from the save that
 * holds it. Null when it would ask nothing, as for a song with no artist.
 */
function lyricsLookupOf(item: SavedItem, trackId: string): LyricsLookup | null {
  if (item.kind === "album") {
    const track = item.tracks.find((entry) => entry.id === trackId);
    const fields =
      track &&
      libraryTrackFields(track, {
        albumTitle: item.route.title,
        artistName: item.route.artistName,
        coverPath: null,
        artworkUrl: null,
        albumMbid: null,
        artistMbid: null,
      });
    return fields ? lyricsLookupFor(fields) : null;
  }
  if (item.kind === "playlist") {
    const job = item.jobs.find((entry) => entry.id === trackId);
    return job
      ? lyricsLookupFor({
          streamPath: getFlowStreamPath(job.id),
          artist: job.artistName,
          title: job.trackName,
          album: job.albumName ?? "",
        })
      : null;
  }
  return lyricsLookupFor(item.track);
}

/** The lyrics mark a file has, counting one not yet written to the record. */
function lyricsMarkOf(trackId: string): LyricsMark | undefined {
  return pendingLyricsMarks.get(trackId) ?? snapshot.files[trackId]?.lyrics;
}

/**
 * Whether a song's lyrics are due to be asked for: never asked, or Aurral
 * had none and the wait for that many misses in a row has passed.
 */
function lyricsDue(mark: LyricsMark | undefined, now: number): boolean {
  if (!mark) return true;
  if (mark.found) return false;
  const waits = LYRICS_RECHECK_DAYS;
  const days = waits[Math.min(mark.missesInARow, waits.length) - 1];
  return now - mark.checkedAt >= days * DAY_MS;
}

/** A saved file whose lyrics are due, with what to ask for them. */
function nextLyricsToSave(): [string, LyricsLookup] | null {
  const now = Date.now();
  for (const item of itemsOf(snapshot)) {
    for (const id of trackIdsOf(item)) {
      const file = snapshot.files[id];
      if (!file || file.bytes === null || lyricsInFlight.has(id)) continue;
      if (!lyricsDue(lyricsMarkOf(id), now)) continue;
      if ((lyricsAttempts.get(id) ?? 0) >= MAX_ATTEMPTS) continue;
      const lookup = lyricsLookupOf(item, id);
      if (lookup) return [id, lookup];
    }
  }
  return null;
}

/**
 * Asks for the lyrics of saved files, a few at a time. After a failed lookup
 * it waits for resumeLyrics or its retry.
 */
async function saveWaitingLyrics(): Promise<void> {
  if (lyricsPumping || lyricsRetry !== null) return;
  lyricsPumping = true;
  try {
    await load();
    await downloadHoldKnown();
    while (
      getPlaybackSettings().saveLyrics &&
      lyricsRetry === null &&
      lyricsInFlight.size < LYRICS_LOOKUPS_AT_ONCE &&
      downloadHold() === null &&
      snapshot.blocked === null &&
      snapshot.userId !== null
    ) {
      const next = nextLyricsToSave();
      if (!next) break;
      void saveLyrics(...next);
    }
  } catch {
  } finally {
    lyricsPumping = false;
  }
  // With nothing out, nothing else would write what came in.
  if (lyricsInFlight.size === 0) writeLyricsMarks();
}

/**
 * What stopped the lookups may have passed, such as the connection or the
 * session coming back: they go on now rather than at their retry.
 */
function resumeLyrics(): void {
  if (lyricsRetry !== null) clearTimeout(lyricsRetry);
  lyricsRetry = null;
  lyricsFailures = 0;
  void saveWaitingLyrics();
}

/**
 * A failure is seldom about one song (an unreachable server, a proxy, a
 * refused session), so every lookup waits, longer with each in a row.
 */
function waitAfterLyricsFailure(): void {
  if (lyricsRetry !== null) return;
  const wait = Math.min(
    LYRICS_RETRY_MS * 2 ** lyricsFailures,
    LYRICS_RETRY_MAX_MS,
  );
  lyricsFailures += 1;
  lyricsRetry = setTimeout(() => {
    lyricsRetry = null;
    void saveWaitingLyrics();
  }, wait);
}

function stopLyricsRetry(): void {
  if (lyricsRetry !== null) clearTimeout(lyricsRetry);
  lyricsRetry = null;
  lyricsFailures = 0;
}

async function saveLyrics(
  trackId: string,
  lookup: LyricsLookup,
): Promise<void> {
  const generation = lyricsGeneration;
  lyricsInFlight.add(trackId);
  try {
    const lyrics = (await getLyrics(lookup)) ?? null;
    const mark = await keepLyrics(trackId, lyrics, generation);
    lyricsFailures = 0;
    if (mark) {
      // The first lyrics on the phone go in the record at once, so Settings
      // knows to ask before turning them off.
      const first = mark.found && !hasLyricsMarked(snapshot);
      pendingLyricsMarks.set(trackId, mark);
      if (first) writeLyricsMarks();
    }
  } catch (error) {
    // A lost connection says nothing about the song, so it costs no try.
    const status = error instanceof ApiError ? error.status : 0;
    if (status !== 0) {
      lyricsAttempts.set(trackId, (lyricsAttempts.get(trackId) ?? 0) + 1);
    }
    waitAfterLyricsFailure();
  } finally {
    lyricsInFlight.delete(trackId);
    // The rest wait together, unless there are plenty or nothing will run
    // again until the retry.
    if (
      pendingLyricsMarks.size >= LYRICS_MARKS_PER_WRITE ||
      (lyricsRetry !== null && lyricsInFlight.size === 0)
    ) {
      writeLyricsMarks();
    }
    void saveWaitingLyrics();
  }
}

/**
 * Writes found lyrics beside the file and returns its new mark. Null when the
 * file went, or the setting was turned off, meanwhile.
 */
async function keepLyrics(
  trackId: string,
  lyrics: Lyrics | null,
  generation: number,
): Promise<LyricsMark | null> {
  const current = () =>
    generation === lyricsGeneration && snapshot.files[trackId] !== undefined;
  if (!current()) return null;
  if (!lyrics) {
    const before = lyricsMarkOf(trackId);
    const missesInARow = before && !before.found ? before.missesInARow + 1 : 1;
    return { found: false, checkedAt: Date.now(), missesInARow };
  }
  const startGeneration = libraryGeneration;
  await writeLyricsFile(trackId, lyrics);
  if (!current()) {
    // With another server's saves open, the name is its track's, and opening
    // this one again deletes the file.
    if (startGeneration === libraryGeneration) deleteLyricsFile(trackId);
    return null;
  }
  return { found: true, checkedAt: Date.now() };
}

/**
 * Puts the lyrics marks gathered so far in the record in one write, rather
 * than a write per song through a backlog.
 */
function writeLyricsMarks(): void {
  if (pendingLyricsMarks.size === 0) return;
  let files: Record<string, SavedFile> | null = null;
  for (const [id, mark] of pendingLyricsMarks) {
    const file = snapshot.files[id];
    if (!file) continue;
    files ??= { ...snapshot.files };
    files[id] = { ...file, lyrics: mark };
  }
  pendingLyricsMarks.clear();
  if (files) commit({ files });
}

function hasLyricsMarked(state: Snapshot): boolean {
  return Object.values(state.files).some((file) => file.lyrics?.found);
}

/**
 * Turning Save Lyrics Offline on asks for every saved song's lyrics, and
 * turning it off deletes them all.
 */
function followLyricsSetting(saveLyrics: boolean): void {
  const was = lyricsSettingOn;
  lyricsSettingOn = saveLyrics;
  if (saveLyrics) {
    if (was !== true) resumeLyrics();
    return;
  }
  if (was === false) return;
  forgetLyrics();
  let files: Record<string, SavedFile> | null = null;
  for (const [id, file] of Object.entries(snapshot.files)) {
    if (!file.lyrics) continue;
    files ??= { ...snapshot.files };
    files[id] = withoutLyrics(file);
  }
  if (files) commit({ files });
}

/** Lookups out are dropped as they land, and the files go. */
function forgetLyrics(): void {
  dropLyricsWork();
  deleteLyricsFiles();
}

function dropLyricsWork(): void {
  lyricsGeneration += 1;
  lyricsAttempts.clear();
  pendingLyricsMarks.clear();
  stopLyricsRetry();
}

function setFile(trackId: string, change: Partial<SavedFile>): void {
  const file = snapshot.files[trackId];
  if (!file) return;
  replaceFile(trackId, { ...file, ...change });
}

function replaceFile(trackId: string, file: SavedFile): void {
  if (!snapshot.files[trackId]) return;
  commit({ files: { ...snapshot.files, [trackId]: file } });
}

function statusOf(state: Snapshot, item: SavedItem): SaveStatus {
  return { item, ...progressOf(state, trackIdsOf(item)) };
}

function progressOf(state: Snapshot, ids: string[]): SaveProgress {
  let saved = 0;
  let failed = 0;
  let bytes = 0;
  for (const id of ids) {
    const file = state.files[id];
    if (file?.bytes != null) {
      saved += 1;
      bytes += file.bytes;
    } else if (file?.failed) {
      failed += 1;
    }
  }
  const total = ids.length;
  const stage: SaveState =
    saved === total
      ? "saved"
      : saved + failed === total
        ? "incomplete"
        : state.blocked !== null
          ? "waiting"
          : "saving";
  return { state: stage, total, saved, failed, bytes };
}

function findStatus(
  state: Snapshot,
  kind: SavedKind,
  id: string,
): SaveStatus | null {
  const item = itemsOf(state).find(
    (entry) => entry.kind === kind && entry.id === id,
  );
  return item ? statusOf(state, item) : null;
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  void load();
  return function unsubscribe(): void {
    listeners.delete(onStoreChange);
  };
}

const getSnapshot = () => snapshot;

function useSnapshot(): Snapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** An item's save, for the signed-in account. Null when it isn't saved. */
export function useSavedStatus(
  kind: SavedKind,
  id: string | null | undefined,
): SaveStatus | null {
  const state = useSnapshot();
  return useMemo(
    () => (id ? findStatus(state, kind, id) : null),
    [state, kind, id],
  );
}

/** What Favorites keeps on the phone for the signed-in account. Null when off. */
export function useFavoritesSave(): FavoritesSaveMode | null {
  const getMode = () => favoritesModeOf(snapshot);
  return useSyncExternalStore(subscribe, getMode, getMode);
}

/** All that Favorites keeps, taken together. Null when Favorites saves nothing. */
export function useFavoritesStatus(): FavoritesStatus | null {
  const state = useSnapshot();
  return useMemo(() => {
    const mode = favoritesModeOf(state);
    if (!mode) return null;
    const ids = new Set(
      itemsOf(state)
        .filter((item) => item.favorite)
        .flatMap(trackIdsOf),
    );
    return { mode, ...progressOf(state, [...ids]) };
  }, [state]);
}

/**
 * The ids of the signed-in account's Keep Updated playlists. Re-renders only
 * when the list changes, not with every file saved.
 */
export function useKeptPlaylistIds(): string[] {
  const getIds = () =>
    itemsOf(snapshot)
      .filter((item) => item.kind === "playlist" && item.keepUpdated)
      .map((item) => item.id)
      .join("\n");
  const joined = useSyncExternalStore(subscribe, getIds, getIds);
  return useMemo(() => (joined ? joined.split("\n") : []), [joined]);
}

/**
 * True once every file of an item is on the phone. Re-renders only when that
 * changes, so a grid of cards can each ask.
 */
export function useIsSaved(
  kind: SavedKind,
  id: string | null | undefined,
): boolean {
  const getSaved = () =>
    !!id && findStatus(snapshot, kind, id)?.state === "saved";
  return useSyncExternalStore(subscribe, getSaved, getSaved);
}

/** True when the signed-in account has this track's file on the phone. */
export function useIsTrackSaved(trackId: string): boolean {
  const getSaved = () => savedTrackIds.has(trackId);
  return useSyncExternalStore(subscribe, getSaved, getSaved);
}

const getSavedTrackIds = () => savedTrackIds;

/**
 * The signed-in account's tracks with a file on the phone, for a Saved
 * Offline filter over songs.
 */
export function useSavedTrackIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, getSavedTrackIds, getSavedTrackIds);
}

/** canPlayNow as a hook: it follows the connection, the saves and the cache. */
export function useCanPlayNow(trackId: string): boolean {
  const offline = useIsOffline();
  const saved = useIsTrackSaved(trackId);
  const cached = useIsTrackCached(trackId);
  return !offline || saved || cached;
}

/**
 * The ids the signed-in account saved of one kind, saving or saved, for a
 * list's Saved Offline filter.
 */
export function useSavedIds(kind: SavedKind): ReadonlySet<string> {
  const state = useSnapshot();
  return useMemo(
    () =>
      new Set(
        itemsOf(state)
          .filter((item) => item.kind === kind)
          .map((item) => item.id),
      ),
    [state, kind],
  );
}

function trackSaveIn(state: Snapshot, trackId: string): TrackSave {
  const items = itemsOf(state);
  const own = items.find((item) => item.kind === "song" && item.id === trackId);
  // A favorite stays while it's a favorite, even one saved by hand too.
  if (own && !own.favorite) {
    return { kind: "own", state: statusOf(state, own).state };
  }
  const holder = items.find(
    (item) => item.kind !== "song" && trackIdsOf(item).includes(trackId),
  );
  if (!holder)
    return own ? { kind: "held", by: "Favorites" } : { kind: "none" };
  if (holder.kind === "album") {
    return { kind: "held", by: holder.route.title };
  }
  return {
    kind: "held",
    by: holder.kind === "playlist" ? holder.playlist.name : "",
  };
}

/**
 * Looks up where a track stands. The lookup changes with every save, so a
 * menu built from it is built again.
 */
export function useTrackSaves(): (trackId: string) => TrackSave {
  const state = useSnapshot();
  return useCallback((trackId: string) => trackSaveIn(state, trackId), [state]);
}

/**
 * True when any user of the open server has a song's lyrics on the phone:
 * turning Save Lyrics Offline off deletes them all. Another server's go when
 * its saves are next opened.
 */
export function useHasSavedLyrics(): boolean {
  const getHas = () => hasLyricsMarked(snapshot);
  return useSyncExternalStore(subscribe, getHas, getHas);
}

/**
 * Bytes on the phone for the signed-in account. A file two saves hold counts
 * once.
 */
export function useSavedBytes(): number {
  const state = useSnapshot();
  return useMemo(() => {
    const ids = new Set(itemsOf(state).flatMap(trackIdsOf));
    let bytes = 0;
    for (const id of ids) bytes += state.files[id]?.bytes ?? 0;
    return bytes;
  }, [state]);
}

/** The signed-in account's saves, newest first. */
export function useSavedItems(): SaveStatus[] {
  const state = useSnapshot();
  return useMemo(() => statusesOf(state), [state]);
}

/** useSavedItems for callers with no screen. */
export async function savedStatuses(): Promise<SaveStatus[]> {
  await savedLibraryReady();
  return statusesOf(snapshot);
}

function statusesOf(state: Snapshot): SaveStatus[] {
  return itemsOf(state)
    .map((item) => statusOf(state, item))
    .sort((a, b) => b.item.savedAt - a.item.savedAt);
}

function parseRecord(raw: string | null): {
  items: SavedItem[];
  files: Record<string, StoredFile>;
  favorites: Record<string, FavoritesSaveMode>;
} {
  const empty = { items: [], files: {}, favorites: {} };
  if (!raw) return empty;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== RECORD_VERSION) return empty;
    // The launch writes the record back, so an old one is upgraded once.
    const items = Array.isArray(parsed.items)
      ? parsed.items.filter(isSavedItem).map(upgradeItem)
      : [];
    const files: Record<string, StoredFile> = {};
    if (isRecord(parsed.files)) {
      for (const [id, file] of Object.entries(parsed.files)) {
        if (isSavedFile(file)) {
          const { loudness, lyrics, source, transcode, resave, ...rest } = file;
          files[id] = {
            ...rest,
            streamPath: upgradeStreamPath(file.streamPath),
            ...(Number.isFinite(loudness) ? { loudness } : {}),
            ...(isLyricsMark(lyrics) ? { lyrics } : {}),
            ...(isFileSource(source) ? { source } : {}),
            ...(isTranscode(transcode) ? { transcode } : {}),
            ...(resave === true ? { resave } : {}),
          };
        }
      }
    }
    const favorites: Record<string, FavoritesSaveMode> = {};
    if (isRecord(parsed.favorites)) {
      for (const [userId, mode] of Object.entries(parsed.favorites)) {
        if (mode === "songs" || mode === "songs-and-albums") {
          favorites[userId] = mode;
        }
      }
    }
    return { items, files, favorites };
  } catch {
    return empty;
  }
}

/**
 * Moves an item saved before Aurral 3.0 onto the new stream route and
 * `libraryAlbumId`.
 */
function upgradeItem(item: SavedItem): SavedItem {
  if (item.kind === "album") {
    const { canonicalAlbumId, lidarrAlbumId, ...route } =
      item.route as StoredAlbumRoute;
    return {
      ...item,
      route: {
        ...route,
        libraryAlbumId: route.libraryAlbumId ?? canonicalAlbumId ?? "",
      },
      tracks: item.tracks.map((track) =>
        track.streamPath
          ? { ...track, streamPath: upgradeStreamPath(track.streamPath) }
          : track,
      ),
    };
  }
  if (item.kind === "song") {
    return {
      ...item,
      track: {
        ...item.track,
        streamPath: upgradeStreamPath(item.track.streamPath),
      },
    };
  }
  return item;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSavedItem(value: unknown): value is SavedItem {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || typeof value.userId !== "number") {
    return false;
  }
  if (value.kind === "album") {
    return isRecord(value.route) && Array.isArray(value.tracks);
  }
  if (value.kind === "playlist") {
    return isRecord(value.playlist) && Array.isArray(value.jobs);
  }
  if (value.kind === "song") {
    return isRecord(value.track) && typeof value.track.streamPath === "string";
  }
  return false;
}

function isLyricsMark(value: unknown): value is LyricsMark {
  if (
    !isRecord(value) ||
    typeof value.checkedAt !== "number" ||
    !Number.isFinite(value.checkedAt)
  ) {
    return false;
  }
  return (
    value.found === true ||
    (value.found === false &&
      typeof value.missesInARow === "number" &&
      Number.isInteger(value.missesInARow) &&
      value.missesInARow >= 1)
  );
}

function isFileSource(value: unknown): value is FileSource {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.bytes === "number" &&
    (value.format === null || typeof value.format === "string") &&
    (value.kbps === null || typeof value.kbps === "number")
  );
}

function isTranscode(value: unknown): value is TranscodeRequest {
  return (
    isRecord(value) &&
    typeof value.format === "string" &&
    Object.hasOwn(TRANSCODE_OUTPUT, value.format) &&
    typeof value.kbps === "number"
  );
}

function isSavedFile(value: unknown): value is StoredFile {
  return (
    isRecord(value) &&
    typeof value.streamPath === "string" &&
    typeof value.name === "string" &&
    (value.bytes === null || typeof value.bytes === "number")
  );
}
