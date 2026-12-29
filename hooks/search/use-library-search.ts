import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { searchLibrary } from "@/lib/api/search";
import { searchKeys } from "@/lib/query-keys";
import { useDebouncedValue } from "./use-debounced-value";

/**
 * Library artists, albums, songs and the user's own playlists that match
 * `query`. Every search screen shares one answer, since one request returns
 * all of them.
 */
export function useLibrarySearch(query: string) {
  const debouncedQuery = useDebouncedValue(query.trim());

  return useQuery({
    queryKey: searchKeys.librarySearch(debouncedQuery),
    queryFn: ({ signal }) => searchLibrary(debouncedQuery, 30, signal),
    enabled: debouncedQuery.length >= 2,
    placeholderData: keepPreviousData,
    // Downloads add songs while the screen is open.
    staleTime: 15 * 1000,
  });
}
