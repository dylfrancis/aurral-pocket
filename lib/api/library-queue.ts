import { api } from "./client";
import type { LibraryQueueTrack } from "@/lib/types/library";

/**
 * Which Library songs a queue plays, as the web player's Songs page builds it:
 * a filter and a sort, such as every favorite, newest first.
 */
export type LibraryQueueSpec = {
  source?: string;
  query?: string;
  genre?: string;
  status?: string;
  artistId?: string | number;
  favorite?: boolean;
  sort?: string;
  direction?: string;
  /** Where the next page starts, for a queue played in order. */
  nextOffset?: number;
};

/** Aurral's most per page. */
export const LIBRARY_QUEUE_PAGE = 100;

/**
 * One page of a Library queue, without the `exclude` track ids. Shuffled,
 * Aurral draws at random; in order, it starts at `offset`.
 */
export async function getLibraryQueue(
  spec: LibraryQueueSpec,
  {
    shuffle,
    offset,
    exclude,
  }: { shuffle: boolean; offset?: number; exclude?: string[] },
): Promise<{ tracks: LibraryQueueTrack[]; hasMore: boolean }> {
  const { tracks, hasMore } = await api.post<{
    tracks?: LibraryQueueTrack[];
    hasMore?: boolean;
  }>("/library/tracks/queue", {
    source: spec.source,
    query: spec.query,
    genre: spec.genre,
    status: spec.status,
    artistId: spec.artistId,
    favorite: spec.favorite,
    sort: spec.sort,
    direction: shuffle ? undefined : spec.direction,
    shuffle,
    offset: shuffle ? undefined : (offset ?? spec.nextOffset ?? 0),
    limit: LIBRARY_QUEUE_PAGE,
    exclude,
  });
  return { tracks: tracks ?? [], hasMore: hasMore === true };
}
