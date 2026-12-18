import { isRecord } from "@/lib/is-record";
import { upgradeStreamPath, type SavedTrack } from "@/lib/player/saved-queue";
import {
  TRANSCODE_OUTPUT,
  type TranscodeRequest,
} from "@/lib/player/transcoding";
import type { FlowJob, SharedPlaylist } from "@/lib/types/flow";
import type { Album, AlbumTrack, Track } from "@/lib/types/library";

/**
 * The record of a server's saves as the phone keeps it. A record an earlier
 * version wrote is upgraded as it's read.
 */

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

/** The file on the server, which the copy on the phone is made from. */
export type FileSource = {
  /** What the original is called on the phone. */
  name: string;
  /** The server's size for it. Zero when it didn't say. */
  bytes: number;
  /** As the player names it, such as "FLAC". */
  format: string | null;
  kbps: number | null;
  /**
   * How many times Aurral's file for the song has been replaced while it was
   * saved. It names the copies, so a new file's copy can sit beside the old
   * file's at the same quality. Absent for the first file.
   */
  revision?: number;
};

/**
 * A file as one quality keeps it. Its name says which, so a new copy can sit
 * beside the one it replaces.
 */
export type FileVersion = {
  name: string;
  /** The size it should come to. Zero when that isn't known. */
  expectedBytes: number;
  /** Saved as Aurral's FLAC copy, for an original the phone can't decode. */
  flacCopy?: true;
  /** Saved as a conversion at this quality. */
  transcode?: TranscodeRequest;
  /** The SD card it's on, by the card's id. Absent on internal storage. */
  volume?: string;
};

/** One audio file, shared by every item that holds its track. */
export type SavedFile = FileVersion & {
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
  /**
   * The file Aurral has now, when it replaced the one the copy on the phone
   * came from. The copy saved again comes from this one.
   */
  newSource?: FileSource;
  /** Aurral's measurement in LUFS, for levelling the file offline. */
  loudness?: number;
  /**
   * Whether the song's lyrics are kept on the phone, or Aurral had none when
   * last asked. Absent until it's asked, once the file is saved.
   */
  lyrics?: LyricsMark;
};

/** A file as the record keeps it. One saved before files kept a source has none. */
export type StoredFile = Omit<SavedFile, "source"> & { source?: FileSource };

export type LyricsMark = (
  | { found: true; checkedAt: number }
  | { found: false; checkedAt: number; missesInARow: number }
) & {
  /**
   * From a version that sends a playlist song's Library ids. Before that,
   * Aurral never looked in the song's file.
   */
  idAware?: true;
};

export type SavedRecord = {
  items: SavedItem[];
  files: Record<string, StoredFile>;
  /** By account id. */
  favorites: Record<string, FavoritesSaveMode>;
};

/**
 * `files` with each one as `change` returns it. The same object when every
 * file comes back unchanged, so there's nothing to commit.
 */
export function mapFiles(
  files: Record<string, SavedFile>,
  change: (file: SavedFile, id: string) => SavedFile,
): Record<string, SavedFile> {
  let result = files;
  for (const [id, file] of Object.entries(files)) {
    const next = change(file, id);
    if (next === file) continue;
    if (result === files) result = { ...files };
    result[id] = next;
  }
  return result;
}

const RECORD_VERSION = 1;

export function stringifyRecord(record: SavedRecord): string {
  return JSON.stringify({ version: RECORD_VERSION, ...record });
}

export function parseRecord(raw: string | null): SavedRecord {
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
          const {
            loudness,
            lyrics,
            source,
            newSource,
            transcode,
            resave,
            volume,
            ...rest
          } = file;
          files[id] = {
            ...rest,
            streamPath: upgradeStreamPath(file.streamPath),
            ...(Number.isFinite(loudness) ? { loudness } : {}),
            ...(isLyricsMark(lyrics) ? { lyrics } : {}),
            ...(isFileSource(source) ? { source } : {}),
            ...(isFileSource(newSource) ? { newSource } : {}),
            ...(isTranscode(transcode) ? { transcode } : {}),
            ...(resave === true ? { resave } : {}),
            ...(typeof volume === "string" && volume ? { volume } : {}),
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
    (value.kbps === null || typeof value.kbps === "number") &&
    (value.revision === undefined ||
      (Number.isInteger(value.revision) && Number(value.revision) > 0))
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
