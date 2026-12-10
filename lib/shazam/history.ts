import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { activeAccountId, scopedName } from "@/lib/account-scope";
import { normalizeForMatch } from "@/lib/shazam/credits";
import type { ShazamMatch } from "@/modules/shazam";

/** A song Shazam identified on this phone, and when it last did. */
export type ShazamHistoryEntry = {
  match: ShazamMatch;
  /** Epoch ms. */
  identifiedAt: number;
};

/** Newest first, one entry per song. */
export type ShazamHistory = readonly ShazamHistoryEntry[];

/** Each account's own, deleted with it. */
export const SHAZAM_HISTORY_KEY = "shazam_history";

const NONE: ShazamHistory = [];

// By account id. A removed account's id goes to the next one added, so
// removing an account forgets its entry here as well as on disk.
const loaded = new Map<string, ShazamHistory>();
const reads = new Map<string, Promise<void>>();
// Writes go out in order, so an older list never lands after a newer one.
const writes = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

function readEntry(value: unknown): ShazamHistoryEntry | null {
  if (!value || typeof value !== "object") return null;
  const { match, identifiedAt } = value as Record<string, unknown>;
  if (typeof identifiedAt !== "number" || !Number.isFinite(identifiedAt)) {
    return null;
  }
  if (!match || typeof match !== "object") return null;
  const fields = match as Record<string, unknown>;
  const title = textOrNull(fields.title);
  if (!title) return null;
  return {
    match: {
      title,
      artist: textOrNull(fields.artist),
      album: textOrNull(fields.album),
      artworkUrl: textOrNull(fields.artworkUrl),
      appleMusicUrl: textOrNull(fields.appleMusicUrl),
      isrc: textOrNull(fields.isrc),
      shazamId: textOrNull(fields.shazamId),
    },
    identifiedAt,
  };
}

/** What's stored, or nothing when it can't be read. */
async function readStored(account: string): Promise<ShazamHistory> {
  try {
    const raw = await AsyncStorage.getItem(
      scopedName(SHAZAM_HISTORY_KEY, account),
    );
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(value)) return NONE;
    return value
      .map(readEntry)
      .filter((entry): entry is ShazamHistoryEntry => entry !== null);
  } catch {
    return NONE;
  }
}

function load(account: string): Promise<void> {
  const pending = reads.get(account);
  if (pending) return pending;
  const read = readStored(account).then((history) => {
    // The account was removed while this ran.
    if (reads.get(account) !== read) return;
    loaded.set(account, history);
    emit();
  });
  reads.set(account, read);
  return read;
}

function save(account: string, history: ShazamHistory): Promise<void> {
  loaded.set(account, history);
  emit();
  const key = scopedName(SHAZAM_HISTORY_KEY, account);
  const write = (writes.get(account) ?? Promise.resolve()).then(() => {
    // A newer list writes itself, and a removed account keeps nothing.
    if (loaded.get(account) !== history) return;
    return history.length > 0
      ? AsyncStorage.setItem(key, JSON.stringify(history))
      : AsyncStorage.removeItem(key);
  });
  const settled = write.catch(() => {});
  writes.set(account, settled);
  return settled;
}

/**
 * Whether two matches are one song: the same Shazam id or ISRC, or the same
 * title and artist, which a song tagged from another release still shares.
 */
export function sameSong(a: ShazamMatch, b: ShazamMatch): boolean {
  if (a.shazamId && a.shazamId === b.shazamId) return true;
  if (a.isrc && a.isrc === b.isrc) return true;
  return (
    normalizeForMatch(a.title) === normalizeForMatch(b.title) &&
    normalizeForMatch(a.artist ?? "") === normalizeForMatch(b.artist ?? "")
  );
}

/**
 * Puts the match at the top of `account`'s history, in place of the same
 * song's older entry, unless that account is removed first.
 */
export async function recordShazamMatch(
  match: ShazamMatch,
  account = activeAccountId(),
): Promise<void> {
  const identifiedAt = Date.now();
  await load(account);
  const history = loaded.get(account);
  if (!history) return;
  await save(account, [
    { match, identifiedAt },
    ...history.filter((entry) => !sameSong(entry.match, match)),
  ]);
}

export async function clearShazamHistory(
  account = activeAccountId(),
): Promise<void> {
  await load(account);
  if (!loaded.has(account)) return;
  await save(account, NONE);
}

/** Drops the account's history from memory; lib/storage.ts deletes it on disk. */
export function forgetShazamHistory(account: string): void {
  loaded.delete(account);
  reads.delete(account);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The active account's history, newest first, and whether it has been read
 * yet. Empty until then.
 */
export function useShazamHistory(): {
  entries: ShazamHistory;
  isLoaded: boolean;
} {
  const account = activeAccountId();
  // Only fills a cache, so it can start during render.
  if (!reads.has(account)) void load(account);
  const entries = useSyncExternalStore(subscribe, () => loaded.get(account));
  return { entries: entries ?? NONE, isLoaded: entries !== undefined };
}
