import { Directory, File, FileMode, Paths } from "expo-file-system";
import { buildAuthenticatedUrl } from "@/lib/api/client";
import { fetchStreamBytes } from "@/lib/api/stream-bytes";
import { flacCopyUrl, mp4CopyUrl } from "@/lib/api/transcoding";
import { isRecord } from "@/lib/is-record";
import { deleteQuietly, enginePath, fileName } from "@/lib/offline/download";
import {
  headExtension,
  readHead,
  type HeadRead,
} from "@/lib/offline/track-head";
import { getPlaybackSettings } from "@/lib/player/playback-settings";
import { timeoutSignal } from "@/lib/timeout-signal";

/**
 * The heads the audio cache keeps: the first seconds of a track, for the
 * player to start from at once while it streams the rest. They have their own
 * part of the cache size, so they don't push out whole files, nor go first as
 * the oldest. lib/offline/audio-cache.ts says which to fetch, and when.
 *
 * A head isn't a fetched track: a track with one still needs a connection.
 */

/** What the player streams a track as: the server's file, or a copy of it. */
export type StreamCopy = "original" | "flac" | "mp4";

/** What a track's head is made from. */
export type HeadSource = {
  streamPath: string;
  copy: StreamCopy;
  audioFormat?: string | null;
  /** Seconds. Zero when Aurral doesn't know it. */
  duration: number;
};

/** A head as the player takes it. */
export type CachedHead = {
  path: string;
  bytes: number;
  totalBytes: number;
  /** The server's file is the same one if it last changed by then. */
  since: number;
};

type KeptHead = {
  name: string;
  bytes: number;
  /** When the track last played, or its head was fetched. */
  usedAt: number;
  copy: StreamCopy;
  totalBytes: number;
  since: number;
};

/** A head read, and when the file it came from was last known to change. */
export type DatedHead = HeadRead & { since: number };

/** Of the cache size. */
const HEADS_SHARE = 0.1;
/**
 * A head comes in parts of this many bytes, so the playing song's stream can
 * have the connection between two.
 */
const PART_BYTES = 1_000_000;
/** A part that takes longer than this ends the fetch. */
const PART_TIMEOUT_MS = 30_000;

let heads: Record<string, KeptHead> = {};

function headDirectory(): Directory {
  return new Directory(Paths.cache, "heads");
}

function fileFor(name: string): File {
  return new File(headDirectory(), name);
}

function isOnDisk(head: KeptHead): boolean {
  try {
    return fileFor(head.name).exists;
  } catch {
    return true;
  }
}

/**
 * Null when the head is of another copy than the one the player streams, or
 * once its file is gone, as the player deletes one the server has a newer file
 * than.
 */
export function cachedHead(
  trackId: string,
  copy: StreamCopy,
): CachedHead | null {
  const head = heads[trackId];
  if (head?.copy !== copy || !isOnDisk(head)) return null;
  const { name, bytes, totalBytes, since } = head;
  return { path: enginePath(fileFor(name)), bytes, totalBytes, since };
}

/** The bytes a track's head takes, or null without one, or one of that copy. */
export function headBytes(trackId: string, copy?: StreamCopy): number | null {
  const head = heads[trackId];
  return head && (!copy || head.copy === copy) ? head.bytes : null;
}

export function allHeadBytes(): number {
  return Object.values(heads).reduce((sum, head) => sum + head.bytes, 0);
}

export function headsCap(): number {
  return getPlaybackSettings().cacheBytes * HEADS_SHARE;
}

/** For the audio cache's record. */
export function headRecord(): Record<string, unknown> {
  return heads;
}

/** Take the heads a record names whose files are there. Returns their tracks. */
export function restoreHeads(record: unknown): string[] {
  heads = {};
  try {
    const directory = headDirectory();
    if (!directory.exists) return [];
    for (const [id, head] of Object.entries(isRecord(record) ? record : {})) {
      if (isKeptHead(head) && fileFor(head.name).exists) heads[id] = head;
    }
    const names = new Set(Object.values(heads).map((head) => head.name));
    for (const entry of directory.list()) {
      if (entry instanceof File && !names.has(entry.name)) deleteQuietly(entry);
    }
  } catch {}
  return Object.keys(heads);
}

export async function storeHead(
  trackId: string,
  source: HeadSource,
  { bytes, totalBytes, since }: DatedHead,
  usedAt: number,
): Promise<void> {
  const name = fileName(
    `${trackId}_${source.copy}`,
    headExtension(bytes),
    source.audioFormat,
  );
  headDirectory().create({ intermediates: true, idempotent: true });
  const file = fileFor(name);
  file.create({ overwrite: true });
  const handle = file.open();
  try {
    await handle.writeBytes(bytes);
  } catch (error) {
    deleteQuietly(file);
    throw error;
  } finally {
    handle.close();
  }
  if (heads[trackId] && heads[trackId].name !== name) dropHeads([trackId]);
  heads = {
    ...heads,
    [trackId]: {
      name,
      bytes: bytes.byteLength,
      usedAt,
      copy: source.copy,
      totalBytes,
      since,
    },
  };
}

/** Moves the track's head, if any, to the back of the eviction order. */
export function touchHead(trackId: string): boolean {
  const head = heads[trackId];
  if (!head) return false;
  heads = { ...heads, [trackId]: { ...head, usedAt: Date.now() } };
  return true;
}

/** Deletes these tracks' heads. Returns the tracks that had one. */
export function dropHeads(trackIds: string[]): string[] {
  const dropped = trackIds.filter((id) => heads[id]);
  if (dropped.length === 0) return [];
  const kept = { ...heads };
  for (const id of dropped) {
    deleteQuietly(fileFor(kept[id].name));
    delete kept[id];
  }
  heads = kept;
  return dropped;
}

export function headTracks(): string[] {
  return Object.keys(heads);
}

/** Those of these tracks whose head's file is gone. */
export function lostHeads(trackIds: string[]): string[] {
  return trackIds.filter((id) => heads[id] && !isOnDisk(heads[id]));
}

/**
 * Brings the heads under their part of the cache. The least recently played go
 * first, then the furthest ahead in `upcoming`, never the playing track's: a
 * seek back would still read it. Returns the tracks that lost theirs.
 */
export function fitHeads(
  upcoming: string[],
  playingId: string | null,
): string[] {
  const over = allHeadBytes() - headsCap();
  if (over <= 0) return [];
  const order = new Map(upcoming.map((id, index) => [id, index]));
  const evictable = Object.keys(heads)
    .filter((id) => id !== playingId)
    .sort((a, b) => {
      const orderA = order.get(a) ?? -1;
      const orderB = order.get(b) ?? -1;
      if (orderA < 0 && orderB < 0) return heads[a].usedAt - heads[b].usedAt;
      if (orderA < 0 || orderB < 0) return orderA - orderB;
      return orderB - orderA;
    });
  const evicted: string[] = [];
  let freed = 0;
  for (const id of evictable) {
    if (freed >= over) break;
    freed += heads[id].bytes;
    evicted.push(id);
  }
  return dropHeads(evicted);
}

/** Deletes them all with their folder. */
export function forgetHeads(): string[] {
  const forgotten = Object.keys(heads);
  heads = {};
  try {
    const directory = headDirectory();
    if (directory.exists) directory.delete();
  } catch {}
  return forgotten;
}

/** Whether a fetched original has the bytes the player would stream. */
export function holdsStream(source: HeadSource): boolean {
  // Aurral's MP4 copy of anything but a FLAC is the file as stored.
  return (
    source.copy !== "mp4" ||
    (!!source.audioFormat && source.audioFormat !== "FLAC")
  );
}

/** The head of a file on the phone, fetched from `since` on. */
export async function cutHead(
  file: File,
  totalBytes: number,
  duration: number,
  since: number,
): Promise<DatedHead | null> {
  const handle = file.open(FileMode.ReadOnly);
  try {
    const head = await readHead(
      async (from, to) => ({
        bytes: await handle.readBytes(to - from),
        totalBytes,
      }),
      duration,
    );
    return head && { ...head, since };
  } finally {
    handle.close();
  }
}

/**
 * Waits for `ready` before each part. Null when the track has no head worth
 * keeping. Throws "HTTP <status>" when the server refuses, 401 without a
 * session.
 */
export async function fetchHead(
  { streamPath, copy, duration }: HeadSource,
  signal: AbortSignal,
  ready: () => Promise<void>,
): Promise<DatedHead | null> {
  let since: number | null = null;
  let totalBytes = Infinity;

  const fetchPart = async (from: number, to: number) => {
    await ready();
    const url = headUrl(streamPath, copy);
    if (!url) throw new Error("HTTP 401");
    const timeout = timeoutSignal(PART_TIMEOUT_MS, signal);
    try {
      const part = await fetchStreamBytes(url, from, to, timeout.signal);
      if (!part) return null;
      if (
        since !== null &&
        (part.lastModified !== since || part.totalBytes !== totalBytes)
      ) {
        throw new Error("the server's file changed between two parts");
      }
      since = part.lastModified;
      totalBytes = part.totalBytes;
      return part.bytes;
    } finally {
      timeout.clear();
    }
  };

  const head = await readHead(async (from, to) => {
    const bytes = new Uint8Array(to - from);
    let received = 0;
    while (received < bytes.length && from + received < totalBytes) {
      const at = from + received;
      const part = await fetchPart(at, Math.min(at + PART_BYTES, to));
      if (!part || part.length === 0) return null;
      bytes.set(part, received);
      received += part.length;
    }
    return { bytes: bytes.subarray(0, received), totalBytes };
  }, duration);
  return head && { ...head, since: since ?? 0 };
}

function headUrl(streamPath: string, copy: StreamCopy): string | null {
  if (copy === "flac") return flacCopyUrl(streamPath);
  if (copy === "mp4") return mp4CopyUrl(streamPath);
  return buildAuthenticatedUrl(streamPath);
}

export function isHeadSource(value: unknown): value is HeadSource {
  return (
    isRecord(value) &&
    typeof value.streamPath === "string" &&
    isStreamCopy(value.copy) &&
    typeof value.duration === "number"
  );
}

function isStreamCopy(value: unknown): value is StreamCopy {
  return value === "original" || value === "flac" || value === "mp4";
}

function isKeptHead(value: unknown): value is KeptHead {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.bytes === "number" &&
    typeof value.usedAt === "number" &&
    isStreamCopy(value.copy) &&
    typeof value.totalBytes === "number" &&
    typeof value.since === "number"
  );
}
