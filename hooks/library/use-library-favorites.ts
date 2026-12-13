import {
  mutationOptions,
  queryOptions,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
  type QueryClient,
} from "@tanstack/react-query";
import {
  FAVORITE_SORT_OPTIONS,
  type LibrarySongSortMode,
} from "@/components/library/AlbumSortPicker";
import {
  favoriteEntityId,
  getCanonicalLibraryPage,
  getLibraryFavorites,
  updateLibraryFavorites,
  type FavoriteKind,
  type TrackFavorite,
} from "@/lib/api/library";
import { invalidateFilteredLists } from "@/hooks/library/library-lists";
import { albumsOfPages } from "@/hooks/library/use-library-albums-all";
import { songsOfPages } from "@/hooks/library/use-song-list";
import { notifyDone, notifyError } from "@/lib/feedback";
import { serverSort } from "@/lib/library-sorts";
import { useIsOffline } from "@/lib/offline/network";
import { libraryKeys } from "@/lib/query-keys";
import type {
  Artist,
  CanonicalPage,
  CanonicalPageKind,
  FavoriteLists,
  LibraryFavorites,
  LibraryListParams,
} from "@/lib/types/library";

/** The server's page cap. */
const PAGE_SIZE = 100;

type FavoriteOrder = Pick<LibraryListParams, "sort" | "direction">;

/** Every page of one kind of favorite. Page 1 gives the count for the rest. */
async function readFavoritePages(
  kind: CanonicalPageKind,
  order: FavoriteOrder,
  artistId: string | undefined,
): Promise<CanonicalPage[]> {
  const read = (page: number) =>
    getCanonicalLibraryPage({
      kind,
      source: "all",
      // Songs with no file can't play, and the web leaves them out too.
      availableOnly: kind === "tracks" ? true : undefined,
      page,
      pageSize: PAGE_SIZE,
      favorite: true,
      artistId,
      ...order,
    });
  const first = await read(1);
  if (!first.hasMore) return [first];
  const pageCount = Math.max(2, Math.ceil(first.total / PAGE_SIZE));
  const rest = await Promise.all(
    Array.from({ length: pageCount - 1 }, (_, index) => read(index + 2)),
  );
  return [first, ...rest];
}

/** Drops an artist an earlier page carried: offsets shift between reads. */
function artistsOfPages(pages: readonly CanonicalPage[]): Artist[] {
  const seenIds = new Set<string>();
  const artists: Artist[] = [];
  for (const artist of pages.flatMap((page) => page.artists)) {
    if (seenIds.has(artist.id)) continue;
    seenIds.add(artist.id);
    artists.push(artist);
  }
  return artists;
}

/** One artist's favorites leave out Artists: the artist is the page. */
async function getFavoriteLists(
  order: FavoriteOrder,
  artistId: string | undefined,
): Promise<FavoriteLists> {
  const [artists, albums, tracks] = await Promise.all([
    artistId ? [] : readFavoritePages("artists", order, artistId),
    readFavoritePages("albums", order, artistId),
    readFavoritePages("tracks", order, artistId),
  ]);
  return {
    artists: artistsOfPages(artists),
    albums: albumsOfPages(albums),
    tracks: songsOfPages(tracks),
  };
}

/**
 * Every favorite, by section, in `sort` order. `artistId`, a canonical id,
 * narrows them to one artist's albums and songs.
 */
export function favoriteListsQuery(
  sort: LibrarySongSortMode,
  artistId?: string,
) {
  const order = serverSort(sort);
  return queryOptions({
    queryKey: libraryKeys.favoriteLists(order, artistId),
    queryFn: () => getFavoriteLists(order, artistId),
  });
}

/**
 * The Favorites screen's sections in `sort` order, read in full so search,
 * Play and Shuffle cover every favorite. No auth guard: call it inside `(app)`.
 */
export function useLibraryFavorites(
  sort: LibrarySongSortMode,
  artistId?: string,
) {
  return useSuspenseQuery({
    ...favoriteListsQuery(sort, artistId),
    // Other clients change favorites too, so opening the screen rereads them.
    staleTime: 0,
  });
}

/**
 * How many of one Library artist's albums and songs are favorites, from the
 * read its Favorites page opens on first.
 */
export function useArtistFavoriteCounts(libraryArtistId: string | undefined) {
  const { data } = useQuery({
    ...favoriteListsQuery(FAVORITE_SORT_OPTIONS[0].key, libraryArtistId),
    staleTime: 0,
    enabled: !!libraryArtistId,
  });
  return { albums: data?.albums.length ?? 0, songs: data?.tracks.length ?? 0 };
}

/** The unpaged read every heart shares, instead of rereading it on each mount. */
export function favoritesQueryOptions() {
  return queryOptions({
    queryKey: libraryKeys.favorites(),
    queryFn: getLibraryFavorites,
  });
}

/**
 * Whether the playing song is a favorite. `trackMbid` finds a library
 * favorite playing from a flow or playlist.
 */
export function useIsFavoriteTrack(
  favorite: TrackFavorite | null,
  trackMbid: string | null,
) {
  return useQuery({
    ...favoritesQueryOptions(),
    enabled: favorite !== null,
    select: (favorites) =>
      favorite !== null && isFavoriteSong(favorites, { favorite, trackMbid }),
  });
}

/**
 * A song in a list, by whichever ids its row has. A queued Library song can
 * have no favorite key, but its stream path names its track.
 */
export type FavoriteSongRef = {
  favorite?: TrackFavorite | null;
  libraryTrackId?: string | null;
  /** Finds a Library favorite from a flow or playlist row. */
  trackMbid?: string | null;
  /** Not reread when a favorite changes, so it stands in until the read arrives. */
  favoriteInList?: boolean;
};

/**
 * Whether a song is a favorite. A toggle still in flight answers first, then
 * the read the player's heart uses, then the list's own copy. Undefined when
 * none of them knows.
 */
export function useIsFavoriteSong(
  song: FavoriteSongRef | null,
): boolean | undefined {
  // Offline, a read would fail and be retried by every row that mounts.
  const offline = useIsOffline();
  const pendingToggle = useMutationState({
    filters: { mutationKey: libraryKeys.favorites(), status: "pending" },
    select: (mutation) => mutation.state.variables as ToggleFavorite,
  }).findLast(
    (toggle) =>
      toggle.kind === song?.favorite?.kind && toggle.key === song.favorite.key,
  );
  const { data } = useQuery({
    ...favoritesQueryOptions(),
    enabled: !offline && (!!song?.favorite || !!song?.libraryTrackId),
    select: (favorites) => !!song && isFavoriteSong(favorites, song),
  });
  return pendingToggle?.starred ?? data ?? song?.favoriteInList;
}

type FavoriteIndex = {
  identityKeys: ReadonlySet<string>;
  trackIds: ReadonlySet<string>;
  availableMbids: ReadonlySet<string>;
  playlistSongIds: ReadonlySet<string>;
};

/** One index per read, so each row's lookup is a set check. */
const favoriteIndexes = new WeakMap<LibraryFavorites, FavoriteIndex>();

function favoriteIndex(favorites: LibraryFavorites): FavoriteIndex {
  const cached = favoriteIndexes.get(favorites);
  if (cached) return cached;
  const index: FavoriteIndex = {
    identityKeys: new Set(
      favorites.tracks.flatMap((track) =>
        track.identityKey ? [track.identityKey] : [],
      ),
    ),
    // A song starred here has no id until the reread, only its key.
    trackIds: new Set(
      favorites.tracks.flatMap((track) =>
        track.id == null ? [] : [String(track.id)],
      ),
    ),
    availableMbids: new Set(
      favorites.tracks.flatMap((track) =>
        track.available && track.mbid ? [track.mbid] : [],
      ),
    ),
    playlistSongIds: new Set(favorites.playlistSongIds),
  };
  favoriteIndexes.set(favorites, index);
  return index;
}

export function isFavoriteSong(
  favorites: LibraryFavorites,
  { favorite, libraryTrackId, trackMbid }: FavoriteSongRef,
) {
  const index = favoriteIndex(favorites);
  if (libraryTrackId && index.trackIds.has(libraryTrackId)) return true;
  if (!favorite) return false;
  if (favorite.kind === "song") return index.identityKeys.has(favorite.key);
  return (
    index.playlistSongIds.has(favoriteEntityId(favorite.kind, favorite.key)) ||
    (!!trackMbid && index.availableMbids.has(trackMbid))
  );
}

/** Under `libraryKeys.favorites()`: the unpaged read, or the screen's lists. */
type CachedFavorites = LibraryFavorites | FavoriteLists;

function withoutFavorite(
  favorites: CachedFavorites,
  kind: FavoriteKind,
  key: string,
): CachedFavorites {
  const keep = (rowKind: FavoriteKind) => (row: { identityKey?: string }) =>
    rowKind !== kind || row.identityKey !== key;
  const lists: FavoriteLists = {
    artists: favorites.artists.filter(keep("artist")),
    albums: favorites.albums.filter(keep("album")),
    tracks: favorites.tracks.filter(keep("song")),
  };
  if (!("playlistSongIds" in favorites)) return lists;
  const removedId = favoriteEntityId(kind, key);
  return {
    ...lists,
    playlistSongIds: favorites.playlistSongIds.filter((id) => id !== removedId),
  };
}

/**
 * The unpaged read with a song just starred, by its key alone. Rows look a
 * song up by that key, and the reread brings the rest of it.
 */
function withSongStarred(
  favorites: LibraryFavorites,
  kind: FavoriteKind,
  key: string,
): LibraryFavorites {
  if (kind === "song") {
    if (favorites.tracks.some((track) => track.identityKey === key)) {
      return favorites;
    }
    const starred = { identityKey: key } as LibraryFavorites["tracks"][number];
    return { ...favorites, tracks: [...favorites.tracks, starred] };
  }
  if (kind !== "flow-song" && kind !== "shared-song") return favorites;
  const id = favoriteEntityId(kind, key);
  if (favorites.playlistSongIds.includes(id)) return favorites;
  return { ...favorites, playlistSongIds: [...favorites.playlistSongIds, id] };
}

export type ToggleFavorite = {
  kind: FavoriteKind;
  key: string;
  starred: boolean;
};

export function useToggleFavorite() {
  return useMutation(toggleFavoriteOptions(useQueryClient()));
}

/**
 * A removal leaves every cached favorites read at once, and a star joins the
 * unpaged read: the reread is slow, and waits on any other toggle in flight.
 * Favorites-only lists reread too; the rest keep a stale `userFavorite`.
 */
export function toggleFavoriteOptions(queryClient: QueryClient) {
  const favoritesKey = libraryKeys.favorites();

  return mutationOptions({
    mutationKey: favoritesKey,
    mutationFn: ({ kind, key, starred }: ToggleFavorite) =>
      updateLibraryFavorites([favoriteEntityId(kind, key)], starred),
    onMutate: async ({ kind, key, starred }) => {
      await queryClient.cancelQueries({ queryKey: favoritesKey });
      const previousReads = queryClient.getQueriesData<CachedFavorites>({
        queryKey: favoritesKey,
      });
      if (!starred) {
        for (const [queryKey, favorites] of previousReads) {
          if (!favorites) continue;
          queryClient.setQueryData(
            queryKey,
            withoutFavorite(favorites, kind, key),
          );
        }
      } else {
        // Only the unpaged read: the screen's lists need the whole row.
        queryClient.setQueryData<LibraryFavorites>(favoritesKey, (favorites) =>
          favorites ? withSongStarred(favorites, kind, key) : favorites,
        );
      }
      return { previousReads };
    },
    onSuccess: (_result, { starred }) =>
      notifyDone(starred ? "Added to Favorites" : "Removed from Favorites"),
    onError: (error, _variables, context) => {
      for (const [queryKey, favorites] of context?.previousReads ?? []) {
        if (favorites) queryClient.setQueryData(queryKey, favorites);
      }
      notifyError("Couldn't update favorites", error);
    },
    // Returned so the toggle stays pending until the reread lands.
    onSettled: () => {
      // A reread before another toggle's request lands would bring its row back.
      if (queryClient.isMutating({ mutationKey: favoritesKey }) > 1) return;
      return Promise.all([
        ...[
          favoritesKey,
          libraryKeys.canonicalArtists(),
          libraryKeys.albumRecords(),
          libraryKeys.trackLists(),
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        invalidateFilteredLists(queryClient, "favorite"),
      ]);
    },
  });
}
