import {
  keepPreviousData,
  useInfiniteQuery,
  type InfiniteData,
} from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { getCanonicalLibraryPage } from "@/lib/api/library";
import { withPageArtist } from "@/lib/library-read";
import { newShuffleSeed, serverSort, shuffleRank } from "@/lib/library-sorts";
import { libraryKeys } from "@/lib/query-keys";
import type {
  Album,
  CanonicalPage,
  LibraryAlbumsParams,
} from "@/lib/types/library";

/** The server's page cap. */
const PAGE_SIZE = 100;

/**
 * Flatten the pages, naming each album's library artist from the page's
 * related artists, as the web's card does, before the album's own credit.
 * Drops an album an earlier page carried: offsets shift when the library
 * changes between two page reads, and Random shuffles again for every page.
 */
function flattenAlbumPages(data: InfiniteData<CanonicalPage>): Album[] {
  return albumsOfPages(data.pages);
}

/** Albums from pages of `GET /library?kind=albums`, named by their artist. */
export function albumsOfPages(pages: readonly CanonicalPage[]): Album[] {
  const seenIds = new Set<string>();
  const albums: Album[] = [];
  for (const page of pages) {
    const artistsById = new Map(page.artists.map((a) => [a.id, a]));
    for (const album of page.albums) {
      if (seenIds.has(album.id)) continue;
      seenIds.add(album.id);
      albums.push(withPageArtist(album, artistsById));
    }
  }
  return albums;
}

function readAlbumPage(params: LibraryAlbumsParams, page: number) {
  return getCanonicalLibraryPage({
    kind: "albums",
    source: "all",
    page,
    pageSize: PAGE_SIZE,
    query: params.query,
    genre: params.genre,
    sort: params.sort,
    direction: params.direction,
    status: params.status,
    favorite: params.favorite,
  });
}

/** Every page of a list at once. Page 1 gives the count for the rest. */
export async function readEveryPage(
  read: (page: number) => Promise<CanonicalPage>,
): Promise<CanonicalPage[]> {
  const first = await read(1);
  if (!first.hasMore) return [first];
  const pageCount = Math.max(2, Math.ceil(first.total / PAGE_SIZE));
  const rest = await Promise.all(
    Array.from({ length: pageCount - 1 }, (_, index) => read(index + 2)),
  );
  return [first, ...rest];
}

/**
 * Every album the list's view matches, for a play of the whole list. Only
 * for a list as short as one's favorites.
 */
export async function readAllAlbums(
  params: LibraryAlbumsParams,
): Promise<Album[]> {
  if (params.sort !== "random") {
    return albumsOfPages(
      await readEveryPage((page) => readAlbumPage(params, page)),
    );
  }
  // The server deals every page of Random apart, so pages read together
  // would repeat some albums and miss others. Deal them here instead.
  const byName = { ...params, ...serverSort("name-asc") };
  const albums = albumsOfPages(
    await readEveryPage((page) => readAlbumPage(byName, page)),
  );
  const seed = newShuffleSeed();
  return albums.sort(
    (a, b) => shuffleRank(seed, a.id) - shuffleRank(seed, b.id),
  );
}

/**
 * The whole-library album list, searched and sorted by the server and read
 * one page at a time as the screen asks. It never drains: a library can hold
 * thousands of albums (see useDrainRemainingPages).
 *
 * A view change keeps the previous albums on screen until the new first page
 * lands. A failed first page reaches the route's error boundary; a failed
 * later page keeps what has loaded. availableOnly is omitted, as on the web.
 */
export function useLibraryAlbumsAll(params: LibraryAlbumsParams) {
  const { serverUrl, token } = useAuth();

  return useInfiniteQuery({
    queryKey: libraryKeys.albumsAll(params),
    queryFn: ({ pageParam }) => readAlbumPage(params, pageParam),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.page + 1 : undefined,
    select: flattenAlbumPages,
    placeholderData: keepPreviousData,
    throwOnError: (_error, query) => query.state.data === undefined,
    enabled: !!serverUrl && !!token,
  });
}
