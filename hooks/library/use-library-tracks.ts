import { queryOptions, useQuery } from "@tanstack/react-query";
import { getCanonicalAlbumTracks } from "@/lib/api/library";
import { libraryKeys } from "@/lib/query-keys";

/**
 * An album's tracks from the paged canonical route.
 *
 * `albumRef` must come from `libraryTracksRef`. It is the Library album id,
 * because the paged route matches nothing else. It is also the query key, so
 * mutations can invalidate the same entry. The read asks for wanted
 * (fileless) tracks explicitly, so they arrive whatever the server's library
 * view hides.
 */
export function libraryTracksQueryOptions(albumRef: string) {
  return queryOptions({
    queryKey: libraryKeys.tracks(albumRef),
    queryFn: () => getCanonicalAlbumTracks(albumRef),
  });
}

export function useLibraryTracks(albumRef: string | undefined) {
  return useQuery({
    ...libraryTracksQueryOptions(albumRef!),
    enabled: !!albumRef,
    // A scan can give a song a new id, and one that ends while the app is in
    // the background isn't heard, however fresh the last read.
    refetchOnWindowFocus: "always",
  });
}
