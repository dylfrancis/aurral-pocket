import type { QueryClient, QueryKey } from "@tanstack/react-query";
import {
  discoverKeys,
  flowKeys,
  isFilteredListKey,
  isLibraryIndexKey,
  libraryKeys,
  searchKeys,
} from "@/lib/query-keys";

/**
 * Reread the Library's own lists after an artist or album joins or leaves it:
 * the Artists, Albums, Songs and Genres screens and Library search may sit
 * under the page that changed it.
 */
export function invalidateLibraryLists(queryClient: QueryClient) {
  for (const queryKey of [
    libraryKeys.artists(),
    libraryKeys.albumsAllViews(),
    libraryKeys.songViews(),
    libraryKeys.genres(),
    searchKeys.librarySearchAll(),
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/**
 * Reread only the lists narrowed by `filter`. Rereading every list would also
 * reshuffle one sorted at random.
 */
export function invalidateFilteredLists(
  queryClient: QueryClient,
  filter: "favorite" | "status",
) {
  return queryClient.invalidateQueries({
    predicate: (query) => isFilteredListKey(query.queryKey, filter),
  });
}

export function invalidateLibraryIndex(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) => isLibraryIndexKey(query.queryKey),
  });
}

/**
 * Rereads what tells a row its song is in the Library, beyond the Library
 * index a scan refreshes: search's catalog and Library songs, the song a
 * Shazam match or shared link names, the charts (kept for half an hour
 * otherwise), Made for You and Deezer playlist pages, and playlist tracks.
 * `jobs: false` leaves the playlists' tracks alone, so a job just marked owned
 * keeps its mark until the scan. Settles once the open screens have read again.
 */
export function invalidateOwnership(
  queryClient: QueryClient,
  { jobs = true }: { jobs?: boolean } = {},
) {
  const keys: QueryKey[] = [
    searchKeys.catalogAll(),
    searchKeys.librarySearchAll(),
    searchKeys.libraryTracksAll(),
    // The genre charts too, which sit under this key.
    discoverKeys.trending(),
    discoverKeys.editorialPlaylistAll(),
  ];
  if (jobs) keys.push(flowKeys.jobsAll());
  return Promise.all(
    keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}

// A song can land before the scan that indexes it, or be deleted after the
// server has answered, so its reads are asked again once that scan reports.
let ownershipStaleUntilScan = false;

export function rereadOwnershipOnNextScan() {
  ownershipStaleUntilScan = true;
}

/** After a Library scan, for songs that landed or went just before it. */
export function rereadOwnershipAfterScan(queryClient: QueryClient) {
  if (!ownershipStaleUntilScan) return;
  ownershipStaleUntilScan = false;
  void invalidateOwnership(queryClient);
}

/** Longer than Aurral takes to delete a playlist's songs and scan. */
const SCAN_WAIT_MS = 5_000;

/**
 * For songs the server deletes only after it answers: a reread now would still
 * find them. The scan that follows refreshes the Library. Its report never
 * reaches a phone whose live connection is down, so that one reads again after
 * a wait.
 */
export function rereadLibraryAfterQueuedDelete(queryClient: QueryClient) {
  rereadOwnershipOnNextScan();
  setTimeout(() => {
    if (!ownershipStaleUntilScan) return;
    void invalidateLibraryIndex(queryClient);
    void invalidateOwnership(queryClient);
  }, SCAN_WAIT_MS);
}
