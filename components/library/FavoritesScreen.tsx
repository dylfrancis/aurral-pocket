import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from "react";
import {
  RefreshControl,
  StyleSheet,
  View,
  type RefreshControlProps,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Stack, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useItemActions } from "@/components/actions/item-actions-context";
import {
  libraryAlbumTarget,
  savedAlbumTarget,
} from "@/components/actions/targets";
import {
  ARTIST_CARD_WIDTH,
  HorizontalArtistCard,
} from "@/components/discover/HorizontalArtistCard";
import { DiscoverRail } from "@/components/discover/DiscoverRail";
import { ALBUM_CARD_WIDTH, AlbumCard } from "@/components/library/AlbumCard";
import {
  FAVORITE_SORT_OPTIONS,
  type LibrarySongSortMode,
} from "@/components/library/AlbumSortPicker";
import { EmptyState } from "@/components/library/EmptyState";
import { sortMenu } from "@/components/library/LibraryListMenus";
import { NO_SCROLL_ANCHOR } from "@/components/library/ReleaseGrid";
import { SongRow } from "@/components/library/SongRow";
import {
  TrackActionsSheet,
  useTrackActions,
} from "@/components/library/TrackActionsSheet";
import { ListPlayRow } from "@/components/library/ListPlayRow";
import { favoritesSaveMenu } from "@/components/offline/favorites-save-menu";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Text } from "@/components/ui/Text";
import { useLibraryFavorites } from "@/hooks/library/use-library-favorites";
import {
  offeredSort,
  useLibraryView,
  type LibraryShow,
} from "@/hooks/library/use-library-view";
import {
  albumTrackArtist,
  albumTrackContext,
} from "@/hooks/library/album-track-context";
import { usePlaySongs } from "@/hooks/library/use-play-songs";
import { useQueueActions } from "@/hooks/library/use-queue-actions";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import {
  readAlbumsSongs,
  songListContext,
  usePlayLibrarySongs,
} from "@/hooks/library/use-play-library-songs";
import { HeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { albumRouteParams, artistRouteId } from "@/lib/library-read";
import type {
  Album,
  Artist,
  FavoriteLists,
  FavoriteTrack,
} from "@/lib/types/library";
import { useFavoritesSaveChoice } from "@/hooks/offline/use-favorites-save";
import {
  SAVED_FAVORITE_SORT_OPTIONS,
  useSavedFavorites,
} from "@/hooks/offline/use-saved-favorites";
import { progressLine } from "@/lib/offline/format";
import { useIsOffline } from "@/lib/offline/network";
import { savedAlbumRoute } from "@/lib/offline/saved-routes";
import type { PlayerAlbumContext } from "@/lib/player/track-item";
import {
  retryFavorites,
  useFavoritesStatus,
  useSavedTrackIds,
} from "@/lib/offline/saved-library";
import { libraryKeys } from "@/lib/query-keys";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { useOpenArtist } from "@/hooks/use-open-artist";
import { useColors } from "@/hooks/use-colors";

/** Cards a row shows before its View All card. */
const ROW_LIMIT = 20;
const FAVORITES = songListContext("Favorites", {
  pathname: "/favorites",
  params: {},
});
const FAVORITE_SORTS = FAVORITE_SORT_OPTIONS.map((option) => option.key);
// Favorites has no Show filter.
const FAVORITE_SHOWS: LibraryShow[] = ["all"];

// Artists and albums each sit in one row of cards. Songs are listed in full:
// they're what Play and Shuffle play.
type FavoriteRow =
  | { type: "artists"; artists: Artist[] }
  | { type: "albums"; albums: Album[] }
  | { type: "songsHeader"; count: number }
  | { type: "track"; track: FavoriteTrack };

function favoriteRows(favorites: FavoriteLists): FavoriteRow[] {
  const { artists, albums, tracks } = favorites;
  return [
    ...(artists.length > 0 ? [{ type: "artists" as const, artists }] : []),
    ...(albums.length > 0 ? [{ type: "albums" as const, albums }] : []),
    ...(tracks.length > 0
      ? [
          { type: "songsHeader" as const, count: tracks.length },
          ...tracks.map((track) => ({ type: "track" as const, track })),
        ]
      : []),
  ];
}

function rowKey(row: FavoriteRow) {
  switch (row.type) {
    case "artists":
    case "albums":
    case "songsHeader":
      return row.type;
    case "track":
      return `track:${row.track.id}`;
  }
}

function matchingFavorites(
  favorites: FavoriteLists,
  query: string,
): FavoriteLists {
  if (!query) return favorites;
  const lowerCaseQuery = query.toLocaleLowerCase();
  const matches = (...fields: (string | undefined)[]) =>
    fields.some((field) => field?.toLocaleLowerCase().includes(lowerCaseQuery));
  return {
    ...favorites,
    artists: favorites.artists.filter((artist) => matches(artist.artistName)),
    albums: favorites.albums.filter((album) =>
      matches(album.albumName, album.artistName),
    ),
    tracks: favorites.tracks.filter((track) =>
      matches(track.trackName, albumTrackArtist(track), track.album?.albumName),
    ),
  };
}

/**
 * Favorites from the server, or with no connection, the favorites Favorites
 * keeps on the phone, as a saved playlist opens offline.
 */
export function FavoritesScreen() {
  const isOffline = useIsOffline();
  const { view, setSort } = useLibraryView(
    "library-favorites",
    FAVORITE_SORTS,
    FAVORITE_SHOWS,
  );
  return isOffline ? (
    <SavedFavorites sort={view.sort} onSort={setSort} />
  ) : (
    <ServerFavorites sort={view.sort} onSort={setSort} />
  );
}

/** One Library artist's favorite albums and songs, by its canonical id. */
export function ArtistFavoritesScreen({ artistId }: { artistId: string }) {
  const { view, setSort } = useLibraryView(
    "artist-favorites",
    FAVORITE_SORTS,
    FAVORITE_SHOWS,
  );
  return (
    <ServerFavorites sort={view.sort} onSort={setSort} artistId={artistId} />
  );
}

type SortProps = {
  sort: LibrarySongSortMode;
  onSort: (sort: LibrarySongSortMode) => void;
};

function ServerFavorites({
  sort,
  onSort,
  artistId,
}: SortProps & { artistId?: string }) {
  const router = useRouter();
  const itemActions = useItemActions();
  const colors = useColors();
  const queryClient = useQueryClient();
  const { data: favorites, refetch } = useLibraryFavorites(sort, artistId);
  // These lists reread on open. The hearts' unpaged read, which a song's sheet
  // also goes by, can be minutes older, so it rereads with them.
  useEffect(() => {
    void queryClient.invalidateQueries({
      queryKey: libraryKeys.favorites(),
      exact: true,
      refetchType: "all",
    });
  }, [queryClient]);
  const { refreshing, onRefresh } = usePullToRefresh(
    refetch,
    "Couldn't refresh favorites",
  );
  const queueContext = useMemo(
    () =>
      artistId
        ? songListContext("Favorites", {
            pathname: "/artist/favorites",
            params: { artistId },
          })
        : FAVORITES,
    [artistId],
  );
  // Recently Played and Most Played leave out what hasn't been played.
  const playedOnly = sort === "played" || sort === "plays";
  return (
    <FavoritesList
      favorites={favorites}
      queueContext={queueContext}
      sortOptions={FAVORITE_SORT_OPTIONS}
      sort={sort}
      onSort={onSort}
      fromPhone={false}
      canSave={!artistId}
      showArtist={!artistId}
      hasViewAll={!artistId}
      canPlayAlbums
      openAlbum={(album) =>
        router.push({
          pathname: "/album/[ref]",
          params: albumRouteParams(album, undefined, album.artistMbid),
        })
      }
      openAlbumActions={(album) =>
        itemActions.openAlbum(libraryAlbumTarget(album))
      }
      emptyMessage={
        playedOnly
          ? "You haven't played any of your favorites yet"
          : artistId
            ? "No favorite albums or tracks by this artist"
            : "Add albums and tracks to your favorites to find them here"
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.brand}
        />
      }
    />
  );
}

/** The favorites kept on the phone, with only the sorts the phone can do. */
function SavedFavorites({ sort, onSort }: SortProps) {
  const router = useRouter();
  const itemActions = useItemActions();
  const savedSort = offeredSort(SAVED_FAVORITE_SORT_OPTIONS, sort);
  const { lists, savedAlbumFor } = useSavedFavorites(savedSort);
  const keepsFavorites = useFavoritesStatus() !== null;
  return (
    <FavoritesList
      favorites={lists}
      sortOptions={SAVED_FAVORITE_SORT_OPTIONS}
      sort={savedSort}
      onSort={onSort}
      fromPhone
      canSave
      hasViewAll
      canPlayAlbums={false}
      openAlbum={(album) => {
        const save = savedAlbumFor(album);
        if (save) router.push(savedAlbumRoute(save));
      }}
      openAlbumActions={(album) => {
        const save = savedAlbumFor(album);
        if (save) itemActions.openAlbum(savedAlbumTarget(save));
      }}
      emptyMessage={
        keepsFavorites
          ? "None of your favorites are on this phone yet"
          : "Save your favorites to this phone to play them without a connection"
      }
    />
  );
}

function FavoritesList({
  favorites,
  queueContext = FAVORITES,
  sortOptions,
  sort,
  onSort,
  fromPhone,
  canSave,
  hasViewAll,
  canPlayAlbums,
  showArtist = true,
  openAlbum,
  openAlbumActions,
  emptyMessage,
  refreshControl,
}: {
  favorites: FavoriteLists;
  queueContext?: PlayerAlbumContext;
  sortOptions: readonly (typeof FAVORITE_SORT_OPTIONS)[number][];
  sort: LibrarySongSortMode;
  onSort: (sort: LibrarySongSortMode) => void;
  /** Read from the phone's saves, so every song in it is on the phone. */
  fromPhone: boolean;
  /** Saving keeps every favorite, so one artist's list doesn't offer it. */
  canSave: boolean;
  /**
   * Whether a row's heading opens the whole list. Without, the row holds
   * every card: one artist's favorites have no such list.
   */
  hasViewAll: boolean;
  /** With no favorite songs, Play reads the albums' songs from the server. */
  canPlayAlbums: boolean;
  /** False on one artist's favorites, where a song's Go to Artist leads back. */
  showArtist?: boolean;
  openAlbum: (album: Album) => void;
  openAlbumActions: (album: Album) => void;
  emptyMessage: string;
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  const router = useRouter();
  const openArtist = useOpenArtist();
  const itemActions = useItemActions();
  const queryClient = useQueryClient();
  const colors = useColors();
  const trackActions = useTrackActions({ showArtist });
  const queue = useQueueActions();
  // The list plays on from a tapped song, so Autoplay waits for its end.
  const playFrom = usePlaySongs(queueContext);
  useBackSwipeStrip();
  const {
    playSongs,
    readAndPlay,
    isLoading: isReadingAlbums,
  } = usePlayLibrarySongs();

  const [searchQuery, setSearchQuery] = useState("");
  const trimmedQuery = searchQuery.trim();
  const shown = useMemo(
    () => matchingFavorites(favorites, trimmedQuery),
    [favorites, trimmedQuery],
  );
  const rows = useMemo(() => favoriteRows(shown), [shown]);
  const playAlbums = (shuffled: boolean) =>
    void readAndPlay(
      () => readAlbumsSongs(shown.albums, queryClient),
      queueContext,
      { shuffled },
    );
  // Stable, because a header rebuild can drop the Android search icon.
  const handleSearchChange = useCallback(
    (event: { nativeEvent: { text: string } }) =>
      setSearchQuery(event.nativeEvent.text),
    [],
  );
  const handleSearchCancel = useCallback(() => setSearchQuery(""), []);
  const saveStatus = useFavoritesStatus();
  const savedIds = useSavedTrackIds();
  // A list from the phone, or Favorites saved whole, is all on the phone, as
  // its toolbar says. A song starred since the save last looked isn't yet.
  // One artist's favorites have no save in the toolbar.
  const holdsEverySong =
    canSave &&
    saveStatus?.state === "saved" &&
    favorites.tracks.every((track) => savedIds.has(String(track.id)));
  const markSaved = !fromPhone && !holdsEverySong;
  const { choose: chooseSave } = useFavoritesSaveChoice();
  const saveLine = canSave ? progressLine(saveStatus) : null;
  // Only these, so the toolbar isn't rebuilt with every file saved.
  const saveMode = saveStatus?.mode ?? null;
  const saveState = saveStatus?.state ?? null;
  const toolbar = useMemo(
    () => (
      <Stack.Toolbar placement="right">
        {canSave
          ? favoritesSaveMenu({
              mode: saveMode,
              state: saveState,
              onChoose: chooseSave,
              onRetry: retryFavorites,
            })
          : null}
        {sortMenu(sortOptions, sort, onSort)}
      </Stack.Toolbar>
    ),
    [sortOptions, sort, onSort, canSave, saveMode, saveState, chooseSave],
  );

  // The whole list opens on the row's order.
  const openAll = (pathname: "/favorite-artists" | "/favorite-albums") =>
    router.push({ pathname, params: { sort } });

  const renderRow = ({ item: row }: { item: FavoriteRow }) => {
    switch (row.type) {
      case "artists":
        return (
          <DiscoverRail
            title="Artists"
            count={row.artists.length}
            items={row.artists}
            keyOf={(artist) => artist.id}
            renderItem={(artist) => (
              <HorizontalArtistCard
                mbid={artist.mbid ?? ""}
                name={artist.artistName}
                imageUrl={artist.coverUrl}
                onPress={() =>
                  openArtist({
                    mbid: artistRouteId(artist),
                    name: artist.artistName,
                  })
                }
                onLongPress={() =>
                  itemActions.openArtist({
                    ref: artistRouteId(artist),
                    name: artist.artistName,
                    coverUrl: artist.coverUrl,
                  })
                }
              />
            )}
            cardSize={ARTIST_CARD_WIDTH}
            cardShape="circle"
            maxVisible={hasViewAll ? ROW_LIMIT : row.artists.length}
            onViewAll={
              hasViewAll ? () => openAll("/favorite-artists") : undefined
            }
            style={styles.rail}
          />
        );
      case "albums":
        return (
          <DiscoverRail
            title="Albums"
            count={row.albums.length}
            items={row.albums}
            keyOf={(album) => album.id}
            renderItem={(album) => (
              <AlbumCard
                album={album}
                showArtist={showArtist}
                onPress={() => openAlbum(album)}
                onLongPress={() => openAlbumActions(album)}
              />
            )}
            cardSize={ALBUM_CARD_WIDTH}
            maxVisible={hasViewAll ? ROW_LIMIT : row.albums.length}
            onViewAll={
              hasViewAll ? () => openAll("/favorite-albums") : undefined
            }
            style={styles.rail}
          />
        );
      case "songsHeader":
        return (
          <View style={styles.row}>
            <SectionHeader title="Songs" count={row.count} />
          </View>
        );
      case "track": {
        const { track } = row;
        return (
          <SongRow
            track={track}
            // Every song here is a favorite.
            markFavorite={false}
            markSaved={markSaved}
            onPress={() => void playFrom(shown.tracks, track)}
            onOpenActions={() =>
              trackActions.open(track, albumTrackContext(track, queryClient))
            }
            onQueue={(place) =>
              void queue.queueSong(
                { track, album: albumTrackContext(track, queryClient) },
                place,
              )
            }
          />
        );
      }
    }
  };

  return (
    <>
      <HeaderSearchBar
        onChangeText={handleSearchChange}
        onCancelButtonPress={handleSearchCancel}
      />
      {toolbar}
      <FlashList
        // A new sort opens at the top; see NO_SCROLL_ANCHOR.
        key={sort}
        maintainVisibleContentPosition={NO_SCROLL_ANCHOR}
        data={rows}
        renderItem={renderRow}
        keyExtractor={rowKey}
        getItemType={(row) => row.type}
        ListHeaderComponent={
          <>
            {shown.tracks.length > 0 ? (
              <ListPlayRow
                title="Favorites"
                underSearchBar
                style={styles.playRow}
                onPlay={() =>
                  void playSongs(shown.tracks, queueContext, {
                    shuffled: false,
                  })
                }
                onShuffle={() =>
                  void playSongs(shown.tracks, queueContext, { shuffled: true })
                }
              />
            ) : canPlayAlbums && shown.albums.length > 0 ? (
              <ListPlayRow
                title="Favorites"
                underSearchBar
                style={styles.playRow}
                disabled={isReadingAlbums}
                onPlay={() => playAlbums(false)}
                onShuffle={() => playAlbums(true)}
              />
            ) : null}
            {saveLine ? (
              <Text
                variant="caption"
                style={[styles.saveLine, { color: colors.subtle }]}
              >
                {saveLine}
              </Text>
            ) : null}
          </>
        }
        ListEmptyComponent={
          trimmedQuery ? (
            <EmptyState
              icon="search"
              message={`No results matching “${trimmedQuery}”`}
            />
          ) : (
            <EmptyState icon="favorite" message={emptyMessage} />
          )
        }
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ backgroundColor: colors.background }}
        refreshControl={refreshControl}
      />
      <TrackActionsSheet
        target={trackActions.target}
        onClose={trackActions.close}
      />
    </>
  );
}

const styles = StyleSheet.create({
  // As the Offline screen's total sits under its play row.
  saveLine: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  row: {
    paddingTop: 6,
  },
  // A little more under a row of covers, so the next section's heading
  // doesn't crowd it. Only below, so Play's gaps stay even.
  rail: {
    paddingTop: 6,
    paddingBottom: 2,
  },
  // The heading below brings its own space, so Play sits as far from it as
  // from the search bar above: 16 points each, measured on an iPhone.
  playRow: {
    paddingBottom: 0,
  },
});
