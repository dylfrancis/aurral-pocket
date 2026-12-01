import type { Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { albumLookupQueryOptions } from "@/hooks/search/use-library-album-lookup";
import { getReleaseGroup } from "@/lib/api/library";
import { lookedUpAlbumHref } from "@/lib/library-read";
import { libraryKeys } from "@/lib/query-keys";
import type { SongAlbumLink } from "@/lib/song-links";

// The server marks a release group's details cacheable for an hour.
const DETAILS_STALE_MS = 60 * 60 * 1000;

/**
 * The page a song's Go to Album opens, as a bare path into the current tab.
 * Null until a release group's lookup and details answer, so a late answer
 * can't move someone who has since gone elsewhere.
 */
export function useSongAlbumHref(link: SongAlbumLink | null): Href | null {
  const releaseGroupMbid = link && !link.ref ? link.mbid : null;
  // Each failure has a fallback, so neither retries: a failed lookup opens
  // the release page, as search's album rows do.
  const lookup = useQuery({
    ...albumLookupQueryOptions(releaseGroupMbid ?? ""),
    enabled: !!releaseGroupMbid,
    retry: false,
  });
  const details = useQuery({
    queryKey: libraryKeys.releaseGroup(releaseGroupMbid ?? ""),
    queryFn: () => getReleaseGroup(releaseGroupMbid!),
    enabled: !!releaseGroupMbid,
    staleTime: DETAILS_STALE_MS,
    retry: false,
  });

  if (!link) return null;
  if (link.ref) {
    return {
      pathname: "/album/[ref]",
      params: {
        ref: link.ref,
        title: link.title,
        // The page names the album's artist from its record, as a song's
        // credit can differ on a compilation. The record has no MBID for it.
        artistMbid: link.artistMbid ?? "",
        albumMbid: link.mbid ?? "",
        coverUrl: link.coverUrl ?? "",
      },
    };
  }
  if (!releaseGroupMbid || lookup.isPending || details.isPending) return null;
  const entry = lookup.data?.[releaseGroupMbid];
  const group = details.data;
  const credit = group?.["artist-credit"]?.[0];
  return lookedUpAlbumHref(
    {
      mbid: releaseGroupMbid,
      title: group?.title || link.title,
      // Without the group's credit, a Library album's page reads its own
      // record, and only the release page has nothing but the song's.
      artistName:
        credit?.name || credit?.artist?.name || (entry ? "" : link.artistName),
      artistMbid: credit?.artist?.id ?? link.artistMbid,
      primaryType: group?.["primary-type"],
      secondaryTypes: group?.["secondary-types"],
      releaseDate: group?.["first-release-date"],
    },
    entry,
  );
}
