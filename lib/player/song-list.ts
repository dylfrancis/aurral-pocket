import {
  getLibraryQueue,
  LIBRARY_QUEUE_PAGE,
  type LibraryQueueSpec,
} from "@/lib/api/library-queue";
import { isRecord } from "@/lib/is-record";
import type { LibraryQueueTrack } from "@/lib/types/library";

/**
 * A Songs list a queue was started from before all of it had loaded: what the
 * list shows, and the song it started from, with `nextOffset` right after it.
 */
export type SongList = LibraryQueueSpec & { startId: string };

/** The most songs one play takes, so even a large Library starts in a moment. */
const MAX_TRACKS = 500;

/** Aurral refuses a longer `exclude`. */
const MAX_EXCLUDED = 2000;

/**
 * A Library queue's songs, up to `MAX_TRACKS`: drawn at random without the
 * `exclude` track ids, or in order from the spec's `nextOffset`.
 */
export async function readLibraryQueue(
  spec: LibraryQueueSpec,
  { shuffle, exclude = [] }: { shuffle: boolean; exclude?: string[] },
): Promise<LibraryQueueTrack[]> {
  const tracks: LibraryQueueTrack[] = [];
  let offset = spec.nextOffset ?? 0;
  for (;;) {
    const page = await getLibraryQueue(spec, {
      shuffle,
      offset,
      exclude: shuffle
        ? [
            ...exclude,
            ...tracks.map((track) => String(track.libraryTrackId)),
          ].slice(-MAX_EXCLUDED)
        : undefined,
    });
    tracks.push(...page.tracks);
    offset += LIBRARY_QUEUE_PAGE;
    if (
      !page.hasMore ||
      page.tracks.length === 0 ||
      tracks.length >= MAX_TRACKS
    ) {
      return tracks;
    }
  }
}

export function parseLibraryQueueSpec(
  raw: Record<string, unknown>,
): LibraryQueueSpec {
  const word = (value: unknown) =>
    typeof value === "string" ? value : undefined;
  const { artistId, favorite, nextOffset } = raw;
  return {
    source: word(raw.source),
    query: word(raw.query),
    genre: word(raw.genre),
    status: word(raw.status),
    artistId:
      typeof artistId === "string" || typeof artistId === "number"
        ? artistId
        : undefined,
    favorite: typeof favorite === "boolean" ? favorite : undefined,
    sort: word(raw.sort),
    direction: word(raw.direction),
    nextOffset:
      typeof nextOffset === "number" && Number.isInteger(nextOffset)
        ? Math.max(0, nextOffset)
        : undefined,
  };
}

/** A saved queue's list. Null when it had none. */
export function parseSongList(raw: unknown): SongList | null {
  if (!isRecord(raw) || typeof raw.startId !== "string") return null;
  return { ...parseLibraryQueueSpec(raw), startId: raw.startId };
}
