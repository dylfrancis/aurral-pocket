import { useCallback, useRef } from "react";
import { useNavigation, useRouter } from "expo-router";
import {
  keepPreviousData,
  queryOptions,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { lookupLibraryAlbums } from "@/lib/api/library";
import { lookedUpAlbumHref } from "@/lib/library-read";
import { libraryKeys } from "@/lib/query-keys";
import type { AlbumLibraryLookup } from "@/lib/types/library";
import type { AlbumStatus, SearchAlbum } from "@/lib/types/search";

// Downloads move an album from partial to available, and nothing invalidates
// the lookup when they finish.
const LOOKUP_STALE_MS = 15_000;

/** The lookup for a comma-joined, sorted set of release-group MBIDs. */
export function albumLookupQueryOptions(key: string) {
  return queryOptions({
    queryKey: libraryKeys.albumLookup(key),
    queryFn: () => lookupLibraryAlbums(key.split(",")),
    staleTime: LOOKUP_STALE_MS,
  });
}

/**
 * The Library album when the album lookup says Aurral has it, else the release
 * page, which a failed lookup opens too. `lookupKey` is the MBID set the
 * lookup was asked for, when wider than this one.
 */
export async function fetchAlbumHref(
  queryClient: QueryClient,
  release: Parameters<typeof lookedUpAlbumHref>[0],
  lookupKey = release.mbid,
) {
  let entry: AlbumLibraryLookup | undefined;
  try {
    const answer = await queryClient.ensureQueryData(
      albumLookupQueryOptions(lookupKey),
    );
    entry = answer[release.mbid];
  } catch {
    // The release page opens.
  }
  return lookedUpAlbumHref(release, entry);
}

/** What the row's badge says about an album the lookup answered for. */
function searchAlbumStatus(entry: AlbumLibraryLookup | undefined): AlbumStatus {
  if (!entry) return "missing";
  return entry.status === "available" ? "available" : "inLibrary";
}

/**
 * Marks search albums from the app contract's album lookup. `openAlbum` waits
 * for the lookup, then opens the Library album or else the release page.
 */
export function useLibraryAlbumLookup(albums: readonly SearchAlbum[]) {
  const router = useRouter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { serverUrl, token } = useAuth();
  const key = [...new Set(albums.map((album) => album.id).filter(Boolean))]
    .sort()
    .join(",");

  const { data } = useQuery({
    ...albumLookupQueryOptions(key),
    enabled: !!serverUrl && !!token && key !== "",
    // The set changes as more results load; keep the marks already known.
    placeholderData: keepPreviousData,
  });

  const statusFor = useCallback(
    (album: SearchAlbum) => searchAlbumStatus(data?.[album.id]),
    [data],
  );

  const opening = useRef(false);
  const openAlbum = useCallback(
    async (album: SearchAlbum) => {
      if (opening.current) return;
      opening.current = true;
      let href;
      try {
        href = await fetchAlbumHref(
          queryClient,
          {
            mbid: album.id,
            title: album.title,
            artistName: album.artistName,
            artistMbid: album.artistMbid,
            primaryType: album.primaryType,
            secondaryTypes: album.secondaryTypes,
            releaseDate: album.releaseDate,
          },
          key.split(",").includes(album.id) ? key : album.id,
        );
      } finally {
        opening.current = false;
      }
      // A slow lookup must not pull back someone who has already moved on.
      if (!navigation.isFocused()) return;

      router.push(href);
    },
    [key, navigation, queryClient, router],
  );

  return { statusFor, openAlbum };
}
