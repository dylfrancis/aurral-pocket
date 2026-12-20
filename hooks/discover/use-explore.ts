import { useMemo } from "react";
import {
  keepPreviousData,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";
import {
  getCommunityPlaylists,
  getExplorePage,
  getPlaylistDirectory,
  searchCatalogPlaylists,
} from "@/lib/api/explore";
import { playlistsForYou } from "@/lib/discover/explore";
import { discoverKeys } from "@/lib/query-keys";
import type { EditorialPlaylistSummary } from "@/lib/types/search";
import { useMadeForYouResponse } from "./use-editorial-playlists";

export function exploreQueryOptions(category?: string, section?: string) {
  return queryOptions({
    queryKey: discoverKeys.explore(category, section),
    queryFn: () => getExplorePage(category, section),
  });
}

/** Explore's home, or one category's page or row. */
export function useExplore(
  category?: string,
  section?: string,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({ ...exploreQueryOptions(category, section), enabled });
}

export function useCommunityPlaylists({
  enabled = true,
}: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: discoverKeys.community(),
    queryFn: getCommunityPlaylists,
    enabled,
  });
}

export function usePlaylistDirectory({
  enabled = true,
}: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: discoverKeys.playlistDirectory(),
    queryFn: getPlaylistDirectory,
    // The genre list changes only with a new catalog.
    staleTime: 60 * 60 * 1000,
    enabled,
  });
}

/** Two letters at least, as the web asks. */
export function useCatalogPlaylistSearch(query: string) {
  const enabled = query.length >= 2;
  return useQuery({
    // Only while searching: a disabled query would show the last term's.
    placeholderData: enabled ? keepPreviousData : undefined,
    queryKey: discoverKeys.catalogPlaylistSearch(query),
    queryFn: async (): Promise<EditorialPlaylistSummary[]> =>
      (await searchCatalogPlaylists(query)).map((result) => ({
        provider: result.source,
        id: result.id,
        name: result.name,
        description: null,
        trackCount: result.trackCount,
        artworkUrl: result.coverUrl,
        curator: result.curator ?? null,
      })),
    enabled,
  });
}

/**
 * Playlists You Might Like, from Explore's home or, for its full list, the
 * "for-you" category.
 */
export function usePlaylistsForYou(
  category?: "for-you",
  { enabled = true }: { enabled?: boolean } = {},
) {
  const explore = useExplore(category, undefined, { enabled });
  const madeForYou = useMadeForYouResponse();
  const community = useCommunityPlaylists({ enabled });
  const playlists = useMemo(
    () =>
      playlistsForYou(
        explore.data?.forYou ?? [],
        madeForYou.data?.discovery ?? [],
        community.data,
      ),
    [explore.data, madeForYou.data, community.data],
  );
  return {
    playlists,
    isLoading: explore.isLoading || madeForYou.isLoading,
    /** The first load failed, so there is nothing to list. */
    isError: explore.isLoadingError,
    refetch: explore.refetch,
  };
}
