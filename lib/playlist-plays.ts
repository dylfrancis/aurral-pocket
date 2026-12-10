import { activeAccountId } from "@/lib/account-scope";
import { createAccountStore, useAccountStore } from "@/lib/account-store";

/**
 * When each playlist last started playing on this phone, in epoch ms, by id.
 * Aurral's play events don't say which playlist a song came from.
 */
export type PlaylistPlays = Readonly<Record<string, number>>;

/** Each account's own, deleted with it. */
export const PLAYLIST_PLAYS_KEY = "playlist_plays";

const NONE: PlaylistPlays = {};

/** Play times that can't be read count as none, so the sort never fails. */
const store = createAccountStore<PlaylistPlays>(
  PLAYLIST_PLAYS_KEY,
  NONE,
  (value) => {
    if (!value || typeof value !== "object") return NONE;
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, number] =>
          typeof entry[1] === "number" && Number.isFinite(entry[1]),
      ),
    );
  },
);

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
  await store.update(account, (plays) => ({ ...plays, [playlistId]: at }));
}

/** Drops the account's play times from memory; lib/storage.ts deletes them on disk. */
export function forgetPlaylistPlays(account: string): void {
  store.forget(account);
}

/**
 * Reads the open account's play times ahead of time, so a list sorted by
 * them, or the Add to Playlist sheet, opens in its order.
 */
export function preloadPlaylistPlays(): void {
  void store.load(activeAccountId());
}

/**
 * The active account's play times, empty until the first read finishes.
 * Call it before anything that suspends, so the read starts on the first
 * render rather than once the page has loaded.
 */
export function usePlaylistPlays(): PlaylistPlays {
  return useAccountStore(store) ?? NONE;
}
