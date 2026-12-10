import { activeAccountId } from "@/lib/account-scope";
import { createAccountStore, useAccountStore } from "@/lib/account-store";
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

/** A history that can't be read counts as empty. */
const store = createAccountStore<ShazamHistory>(
  SHAZAM_HISTORY_KEY,
  NONE,
  (value) =>
    Array.isArray(value)
      ? value
          .map(readEntry)
          .filter((entry): entry is ShazamHistoryEntry => entry !== null)
      : NONE,
);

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
  await store.update(account, (history) => [
    { match, identifiedAt },
    ...history.filter((entry) => !sameSong(entry.match, match)),
  ]);
}

export function clearShazamHistory(account = activeAccountId()): Promise<void> {
  return store.update(account, () => NONE);
}

/** Drops the account's history from memory; lib/storage.ts deletes it on disk. */
export function forgetShazamHistory(account: string): void {
  store.forget(account);
}

/**
 * The active account's history, newest first, and whether it has been read
 * yet. Empty until then.
 */
export function useShazamHistory(): {
  entries: ShazamHistory;
  isLoaded: boolean;
} {
  const entries = useAccountStore(store);
  return { entries: entries ?? NONE, isLoaded: entries !== undefined };
}
