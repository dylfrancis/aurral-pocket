import { queryOptions, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { getCanonicalArtist, getLibraryArtist } from "@/lib/api/library";
import { libraryKeys } from "@/lib/query-keys";

export function libraryArtistQueryOptions(mbid: string) {
  return queryOptions({
    queryKey: libraryKeys.artist(mbid),
    queryFn: () => getLibraryArtist(mbid),
    throwOnError: (_error, query) => query.state.data === undefined,
  });
}

export function useLibraryArtist(mbid: string | undefined) {
  const { serverUrl, token } = useAuth();

  return useQuery({
    ...libraryArtistQueryOptions(mbid!),
    enabled: !!mbid && !!serverUrl && !!token,
  });
}

export function canonicalArtistQueryOptions(artistRef: string) {
  return queryOptions({
    queryKey: libraryKeys.canonicalArtist(artistRef),
    queryFn: () => getCanonicalArtist(artistRef),
  });
}

/**
 * The artist's canonical row, which has the `coverUrl` the single-artist read
 * lacks.
 */
export function useCanonicalArtist(artistRef: string | undefined) {
  const { serverUrl, token } = useAuth();

  return useQuery({
    ...canonicalArtistQueryOptions(artistRef!),
    enabled: !!artistRef && !!serverUrl && !!token,
  });
}
