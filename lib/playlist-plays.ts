import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { activeAccountId, scopedName } from "@/lib/account-scope";

/**
 * When each playlist last started playing on this phone, in epoch ms, by id.
 * Aurral's play events don't say which playlist a song came from.
 */
export type PlaylistPlays = Readonly<Record<string, number>>;

/** Each account's own, deleted with it. */
export const PLAYLIST_PLAYS_KEY = "playlist_plays";

const NONE: PlaylistPlays = {};

// By account id. A removed account's id goes to the next one added, so
// removing an account forgets its entry here as well as on disk.
const loaded = new Map<string, PlaylistPlays>();
const reads = new Map<string, Promise<void>>();
// Writes go out in order, so an older set never lands after a newer one.
const writes = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** What's stored, or nothing when it can't be read: the sort never fails. */
async function readStored(account: string): Promise<PlaylistPlays> {
  try {
    const raw = await AsyncStorage.getItem(
      scopedName(PLAYLIST_PLAYS_KEY, account),
    );
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== "object") return NONE;
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, number] =>
          typeof entry[1] === "number" && Number.isFinite(entry[1]),
      ),
    );
  } catch {
    return NONE;
  }
}

function load(account: string): Promise<void> {
  const pending = reads.get(account);
  if (pending) return pending;
  const read = readStored(account).then((plays) => {
    // The account was removed while this ran.
    if (reads.get(account) !== read) return;
    loaded.set(account, plays);
    emit();
  });
  reads.set(account, read);
  return read;
}

function save(account: string, plays: PlaylistPlays): Promise<void> {
  loaded.set(account, plays);
  emit();
  const write = (writes.get(account) ?? Promise.resolve()).then(() => {
    // A newer set writes itself, and a removed account keeps nothing.
    if (loaded.get(account) !== plays) return;
    return AsyncStorage.setItem(
      scopedName(PLAYLIST_PLAYS_KEY, account),
      JSON.stringify(plays),
    );
  });
  const settled = write.catch(() => {});
  writes.set(account, settled);
  return settled;
}

/** When the playlist last started playing, or undefined if it never has. */
export function playlistPlayedAt(
  plays: PlaylistPlays,
  playlistId: string,
): number | undefined {
  return Object.hasOwn(plays, playlistId) ? plays[playlistId] : undefined;
}

/** Marks the playlist played now for `account`, unless that account is removed first. */
export async function recordPlaylistPlay(
  playlistId: string,
  account = activeAccountId(),
): Promise<void> {
  const at = Date.now();
  await load(account);
  const plays = loaded.get(account);
  if (!plays) return;
  await save(account, { ...plays, [playlistId]: at });
}

/** Drops the account's play times from memory; lib/storage.ts deletes them on disk. */
export function forgetPlaylistPlays(account: string): void {
  loaded.delete(account);
  reads.delete(account);
  emit();
}

/**
 * Reads the open account's play times ahead of time, so a list sorted by
 * them, or the Add to Playlist sheet, opens in its order.
 */
export function preloadPlaylistPlays(): void {
  void load(activeAccountId());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The active account's play times, empty until the first read finishes.
 * Call it before anything that suspends, so the read starts on the first
 * render rather than once the page has loaded.
 */
export function usePlaylistPlays(): PlaylistPlays {
  const account = activeAccountId();
  // Only fills a cache, so it can start during render.
  if (!reads.has(account)) void load(account);
  return useSyncExternalStore(subscribe, () => loaded.get(account) ?? NONE);
}
