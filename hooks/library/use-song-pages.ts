import { useQuery } from "@tanstack/react-query";
import { useLibraryAlbum } from "@/hooks/library/use-library-albums";
import { albumLookupQueryOptions } from "@/hooks/search/use-library-album-lookup";
import { getReleaseGroup } from "@/lib/api/library";
import { artistPageHref, lookedUpAlbumHref } from "@/lib/library-read";
import { useIsOffline } from "@/lib/offline/network";
import {
  useHasSavedMusicBy,
  useSavedAlbum,
  type SavedAlbum,
} from "@/lib/offline/saved-library";
import { savedAlbumRoute } from "@/lib/offline/saved-routes";
import { libraryKeys } from "@/lib/query-keys";
import type {
  SongAlbumLink,
  SongArtistLink,
  SongPageLinks,
} from "@/lib/song-links";
import { sameName } from "@/lib/strings";

// The server marks a release group's details cacheable for an hour.
const DETAILS_STALE_MS = 60 * 60 * 1000;

type PageParams<Key extends string> = Record<Key, string> &
  Record<string, string>;

/** A page as a bare path, which opens in the tab it's pushed from. */
export type SongPageHref =
  | { pathname: "/album/[ref]"; params: PageParams<"ref"> }
  | { pathname: "/release/[mbid]"; params: PageParams<"mbid"> }
  | { pathname: "/artist/[mbid]"; params: PageParams<"mbid"> };

export type SongPages = {
  /** `href` is null until the lookups say which page the album has. */
  album: { href: SongPageHref | null } | null;
  artist: { href: SongPageHref } | null;
};

/** False for the page a menu is on, which leaves out the link to itself. */
export type SongPagesShown = { album?: boolean; artist?: boolean };

/**
 * Where a song's Go to Album and Go to Artist go, for every menu that offers
 * them. Offline, the pages show only what's saved on the phone: an album saved
 * whole, and an artist with any music saved.
 */
export function useSongPages(
  links: SongPageLinks,
  { album: showAlbum = true, artist: showArtist = true }: SongPagesShown = {},
): SongPages {
  const offline = useIsOffline();
  const savedAlbum = useSavedAlbum(offline ? links.album : null);
  const albumLink = showAlbum ? links.album : null;
  const albumHref = useAlbumHref(offline ? null : albumLink);
  const artistLink = useArtistLink(showArtist ? links : null, {
    offline,
    savedAlbum,
  });
  const hasSavedMusic = useHasSavedMusicBy(offline ? artistLink : null);

  return {
    album: offline
      ? albumLink && savedAlbum && { href: savedAlbumRoute(savedAlbum) }
      : albumLink && { href: albumHref },
    artist:
      artistLink && (!offline || hasSavedMusic)
        ? { href: artistPageHref(artistLink) }
        : null,
  };
}

/**
 * Null until a release group's lookup and details answer, so a late answer
 * can't move someone who has since gone elsewhere.
 */
function useAlbumHref(link: SongAlbumLink | null): SongPageHref | null {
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
        // credit can differ on a compilation.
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

/**
 * A Library song with no artist id, as search sends for an untagged artist,
 * takes its album's artist if it is credited to that artist, as on the web: a
 * compilation's song isn't. Offline, the album saved on the phone names it.
 */
function useArtistLink(
  links: SongPageLinks | null,
  { offline, savedAlbum }: { offline: boolean; savedAlbum: SavedAlbum | null },
): SongArtistLink | null {
  const albumRef = links && !links.artist ? links.album?.ref : null;
  const { data: album } = useLibraryAlbum(
    (offline ? null : albumRef) ?? undefined,
  );

  if (links?.artist) return links.artist;
  if (!albumRef) return null;
  const route = savedAlbum?.route;
  const albumArtist = offline
    ? route && {
        mbid: route.artistMbid || route.artistId,
        name: route.artistName,
      }
    : album && { mbid: album.artistId, name: album.artistName };
  if (!albumArtist?.mbid) return null;
  const credit = links?.album?.artistName ?? "";
  if (credit.trim() && !sameName(credit, albumArtist.name)) return null;
  return albumArtist;
}
