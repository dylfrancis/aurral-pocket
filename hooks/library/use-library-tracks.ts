import { queryOptions, useQuery } from "@tanstack/react-query";
import { getCanonicalAlbumTracks } from "@/lib/api/library";
import { useIsOffline } from "@/lib/offline/network";
import type { LibrarySongIds } from "@/lib/player/track-item";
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
  });
}

/** Share the album cache between playlist rows and Track Info. */
export function useLibraryTrack(ids: LibrarySongIds | null | undefined) {
  const offline = useIsOffline();
  const { data } = useQuery({
    ...libraryTracksQueryOptions(ids?.libraryAlbumId ?? ""),
    enabled: !!ids && !offline,
    select: (tracks) =>
      tracks.find((track) => String(track.id) === ids?.libraryTrackId),
  });
  return data;
}
