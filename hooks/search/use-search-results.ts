import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import {
  useEditorialShelf,
  useMadeForYou,
} from "@/hooks/discover/use-editorial-playlists";
import {
  flowStatusQueryOptions,
  usePlaylistStatusPushes,
} from "@/hooks/flow/use-flow-status";
import { useCatalogSearch } from "@/hooks/search/use-catalog-search";
import { useDebouncedValue } from "@/hooks/search/use-debounced-value";
import { useLibrarySearch } from "@/hooks/search/use-library-search";
import { useTagSuggestions } from "@/hooks/search/use-tag-suggestions";
import { searchKeys } from "@/lib/query-keys";
import {
  mergeAlbums,
  mergeArtists,
  mergePlaylists,
  mergeSongs,
} from "@/lib/search-results";

/** From two characters a search runs. A tag search starts with "#". */
export function searchQueryKind(query: string) {
  const trimmed = query.trimStart();
  if (trimmed.startsWith("#")) {
    const tag = trimmed.slice(1).trim();
    return { isTagSearch: true, tag, hasQuery: tag.length >= 2 };
  }
  return { isTagSearch: false, tag: "", hasQuery: query.trim().length >= 2 };
}

/** Offline, a query is paused instead, with nothing on its way. */
const isFetchingFirst = (query: { isPending: boolean; fetchStatus: string }) =>
  query.isPending && query.fetchStatus === "fetching";

/**
 * Tags, artists, albums, songs and playlists for one search, only from
 * answers to this query. Discover's playlists are filtered on the phone.
 */
export function useSearchResults(query: string) {
  const { isTagSearch, tag, hasQuery } = searchQueryKind(query);
  const textQuery = isTagSearch ? "" : query;

  const catalog = useCatalogSearch(textQuery);
  const library = useLibrarySearch(textQuery);
  const { data: tags } = useTagSuggestions(isTagSearch ? tag : textQuery);

  const isTextSearch = hasQuery && !isTagSearch;
  // Without this permission, Search shows only the account's own flows, none
  // of Discover's playlists.
  const searchesPlaylists =
    useHasPermission()("accessPlaylists") && isTextSearch;
  const userId = useAuth().user?.id;
  const madeForYou = useMadeForYou({ enabled: searchesPlaylists });
  const deezerShelf = useEditorialShelf(undefined, {
    enabled: searchesPlaylists,
  });
  // Says which of your playlists are saved copies of Discover's, which the
  // search's own answer doesn't.
  const { isConnected } = usePlaylistStatusPushes(searchesPlaylists);
  const playlistStatus = useQuery({
    ...flowStatusQueryOptions(),
    enabled: searchesPlaylists,
    refetchOnWindowFocus: isConnected ? false : "always",
    throwOnError: false,
  });
  const catalogPending =
    isTextSearch && (catalog.isLoading || catalog.isPlaceholderData);
  const libraryPending =
    isTextSearch && (library.isLoading || library.isPlaceholderData);
  const catalogData =
    isTextSearch && !catalogPending ? catalog.data : undefined;
  const libraryData =
    isTextSearch && !libraryPending ? library.data : undefined;

  const artists = useMemo(
    () => mergeArtists(libraryData?.artists ?? [], catalogData?.artists ?? []),
    [libraryData, catalogData],
  );
  const albums = useMemo(
    () => mergeAlbums(libraryData?.albums ?? [], catalogData?.albums ?? []),
    [libraryData, catalogData],
  );
  const songs = useMemo(
    () => mergeSongs(libraryData?.tracks ?? [], catalogData?.songs ?? []),
    [libraryData, catalogData],
  );
  // Discover's playlists wait for your own, so a saved copy never shows twice
  // and nothing moves in above them, and match the same debounced query.
  const playlistQuery = useDebouncedValue(textQuery.trim());
  const statusLoading = searchesPlaylists && isFetchingFirst(playlistStatus);
  const playlistsSettled = !libraryPending && !statusLoading;
  const playlistsPending =
    libraryPending ||
    statusLoading ||
    (searchesPlaylists &&
      (isFetchingFirst(madeForYou) || isFetchingFirst(deezerShelf)));
  const madeForYouPlaylists = madeForYou.data;
  const shelf = deezerShelf.data;
  const deezerPlaylists = useMemo(
    () =>
      shelf && [
        ...shelf.forYou,
        ...shelf.categories.flatMap((category) => category.playlists),
      ],
    [shelf],
  );
  const staticPlaylists = playlistStatus.data?.staticPlaylists;
  useRefetchOnPlaylistChange(staticPlaylists);
  const playlists = useMemo(
    () =>
      mergePlaylists({
        query: playlistQuery,
        library: libraryData?.playlists ?? [],
        madeForYou:
          searchesPlaylists && playlistsSettled
            ? (madeForYouPlaylists ?? [])
            : [],
        deezer:
          searchesPlaylists && playlistsSettled ? (deezerPlaylists ?? []) : [],
        staticPlaylists: staticPlaylists ?? [],
        userId,
      }),
    [
      playlistQuery,
      libraryData,
      searchesPlaylists,
      playlistsSettled,
      madeForYouPlaylists,
      deezerPlaylists,
      staticPlaylists,
      userId,
    ],
  );

  const catalogDown =
    isTextSearch &&
    !catalogPending &&
    (catalog.isError || catalogData?.status === "unavailable");

  const { refetch: refetchCatalog } = catalog;
  const { refetch: refetchLibrary } = library;
  const { refetch: refetchMadeForYou } = madeForYou;
  const { refetch: refetchPlaylistStatus } = playlistStatus;
  const retryCatalog = useCallback(
    () => void refetchCatalog(),
    [refetchCatalog],
  );
  const refetch = useCallback(
    () =>
      Promise.all([
        refetchCatalog(),
        refetchLibrary(),
        // Not the Deezer shelf, which Aurral refreshes once a day.
        ...(searchesPlaylists
          ? [refetchMadeForYou(), refetchPlaylistStatus()]
          : []),
      ]),
    [
      refetchCatalog,
      refetchLibrary,
      searchesPlaylists,
      refetchMadeForYou,
      refetchPlaylistStatus,
    ],
  );

  const pending = catalogPending || libraryPending;

  return {
    isTagSearch,
    hasQuery,
    tags: hasQuery ? (tags ?? []) : [],
    artists,
    albums,
    songs,
    playlists,
    /** Either source is still answering, so a merged section may grow. */
    pending,
    playlistsPending,
    catalogDown,
    retryCatalog,
    refetch,
  };
}

export type SearchResultsData = ReturnType<typeof useSearchResults>;

/**
 * A saved, renamed or deleted playlist reaches the status first. Asks the
 * library search again then, so a saved copy takes its Discover row's place.
 */
function useRefetchOnPlaylistChange(
  staticPlaylists: readonly { id: string; name: string }[] | undefined,
) {
  const queryClient = useQueryClient();
  const signature = staticPlaylists
    ?.map(({ id, name }) => `${id}:${name}`)
    .sort()
    .join("\n");
  const previous = useRef(signature);
  useEffect(() => {
    const before = previous.current;
    previous.current = signature;
    if (
      before !== undefined &&
      signature !== undefined &&
      before !== signature
    ) {
      void queryClient.invalidateQueries({
        queryKey: searchKeys.librarySearchAll(),
      });
    }
  }, [signature, queryClient]);
}
