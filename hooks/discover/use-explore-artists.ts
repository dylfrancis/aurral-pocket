import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { getExploreArtists } from "@/lib/api/explore";
import {
  appendArtists,
  artistMatchKeys,
  nextExploreSeeds,
} from "@/lib/discover/explore";
import { discoverKeys } from "@/lib/query-keys";
import type { ExploreArtistsPage } from "@/lib/types/explore";
import type { DiscoveryArtist, DiscoveryResponse } from "@/lib/types/search";
import { useDiscovery } from "./use-discovery";
import { useHiddenArtists } from "./use-hidden-artists";

type PageParam = { seeds: string[]; position: number };

/** Pages in a row that added no one before loading stops by itself. */
const EMPTY_PAGES_BEFORE_STOP = 3;

/**
 * The recommendations, then artists related to them, page by page. Hidden
 * artists, the seeds the recommendations came from, and repeats are left out.
 */
function collectArtists(
  discovery: DiscoveryResponse | undefined,
  pages: readonly ExploreArtistsPage[],
  hidden: ReadonlySet<string>,
) {
  const seen = new Set<string>();
  const artists: DiscoveryArtist[] = [];
  appendArtists(artists, seen, discovery?.recommendations ?? [], hidden);
  for (const seed of discovery?.basedOn ?? []) {
    for (const key of artistMatchKeys(seed)) seen.add(key);
  }
  let emptyPages = 0;
  for (const page of pages) {
    const added = appendArtists(artists, seen, page.recommendations, hidden);
    emptyPages = added ? 0 : emptyPages + 1;
  }
  const consumed = new Set(pages.flatMap((page) => page.consumed));
  const next: PageParam = {
    seeds: nextExploreSeeds(artists, consumed),
    position: artists.length,
  };
  return { artists, next, emptyPages };
}

/**
 * For You's artist rows and the Keep Exploring page share one list. Nothing
 * past the recommendations loads until `loadMore` is called.
 */
export function useExploreArtists() {
  const discovery = useDiscovery();
  const hidden = useHiddenArtists();
  const initial = useMemo(
    () => collectArtists(discovery.data, [], hidden),
    [discovery.data, hidden],
  );

  const query = useInfiniteQuery({
    queryKey: discoverKeys.exploreArtists(discovery.data?.lastUpdated ?? null),
    queryFn: ({ pageParam }) =>
      getExploreArtists(pageParam.seeds, pageParam.position),
    initialPageParam: initial.next,
    getNextPageParam: (_last, pages) => {
      const { next } = collectArtists(discovery.data, pages, hidden);
      return next.seeds.length > 0 ? next : undefined;
    },
    enabled: false,
    retry: false,
  });

  const pages = query.data?.pages;
  const { artists, next, emptyPages } = useMemo(
    () => (pages ? collectArtists(discovery.data, pages, hidden) : initial),
    [discovery.data, pages, hidden, initial],
  );

  const stalled = query.isError || emptyPages >= EMPTY_PAGES_BEFORE_STOP;
  return {
    artists,
    /** The recommendations alone, before any related artists. */
    recommendations: discovery.data?.recommendations ?? [],
    hidden,
    isLoading: discovery.isLoading,
    /** The recommendations themselves failed to load. */
    isError: discovery.isError,
    retry: discovery.refetch,
    isFetchingMore: query.isFetching,
    /** Seeds are left for another page, even after a stall. */
    canLoadMore: next.seeds.length > 0,
    /** Loading stopped on an error or empty pages; a tap can still go on. */
    stalled,
    loadMore: () => {
      if (!query.isFetching && next.seeds.length > 0) {
        void query.fetchNextPage({ cancelRefetch: false });
      }
    },
  };
}
