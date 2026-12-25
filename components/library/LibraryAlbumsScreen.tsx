import { useCallback, useMemo } from "react";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useItemActions } from "@/components/actions/item-actions-context";
import {
  libraryAlbumTarget,
  savedAlbumTarget,
} from "@/components/actions/targets";
import { AlbumCard } from "@/components/library/AlbumCard";
import {
  SAVED_ALBUM_SORT_OPTIONS,
  SAVED_FAVORITE_ALBUM_SORT_OPTIONS,
} from "@/components/library/AlbumSortPicker";
import { statusSection } from "@/components/library/LibraryListMenus";
import { ListPlayRow } from "@/components/library/ListPlayRow";
import { ReleaseGrid } from "@/components/library/ReleaseGrid";
import { MediaRow } from "@/components/ui/MediaRow";
import { menuOptionSection } from "@/components/ui/MenuOptions";
import { SavedMark, albumSavedId } from "@/components/offline/SavedMark";
import { useAlbumGrid } from "@/hooks/library/use-album-grid";
import { readAllAlbums } from "@/hooks/library/use-library-albums-all";
import {
  readAlbumsSongs,
  readFirstSongs,
  readShuffleSongs,
  songListContext,
  usePlayLibrarySongs,
} from "@/hooks/library/use-play-library-songs";
import {
  offeredSort,
  type LibraryShow,
} from "@/hooks/library/use-library-view";
import { offlineQueue } from "@/hooks/offline/use-play-saved-songs";
import { useSavedAlbums } from "@/hooks/offline/use-saved-albums";
import { useStartQueue } from "@/hooks/player/use-start-queue";
import { albumRouteParams } from "@/lib/library-read";
import { useIsOffline } from "@/lib/offline/network";
import { useSavedItems } from "@/lib/offline/saved-library";
import { savedAlbumRoute } from "@/lib/offline/saved-routes";
import type { Album } from "@/lib/types/library";

const FAVORITE_ALBUMS = songListContext("Favorite Albums", {
  pathname: "/favorite-albums",
  params: {},
});

const genreContext = (genre: string) =>
  songListContext(genre, { pathname: "/genre/[genre]", params: { genre } });

/**
 * Every album in the library, or in one genre, or every favorite album. No
 * download statuses: the read would cover every page loaded, up to the whole
 * library.
 *
 * The whole library can show only what's saved on the phone, and does by
 * itself with no connection. A genre can't: a save doesn't keep its genres.
 * Saved albums are sorted on the phone, so they take fewer sorts and no
 * status.
 */
export function LibraryAlbumsScreen({
  genre,
  openedSort,
  recentlyPlayed,
  favorites = false,
}: {
  genre?: string;
  /** The sort a Library home rail or a Favorites row opened the list on. */
  openedSort?: string;
  /** The Recently Played tab: its own sort and filters, latest play first. */
  recentlyPlayed?: boolean;
  /** Favorite Albums: only favorites, with Play and Shuffle for all of them. */
  favorites?: boolean;
}) {
  const grid = useAlbumGrid({ genre, openedSort, recentlyPlayed, favorites });
  const router = useRouter();
  const queryClient = useQueryClient();
  const isOffline = useIsOffline();
  const canShowSaved = !genre;
  const showSaved = canShowSaved && (isOffline || grid.show === "saved");
  const savedSortOptions = favorites
    ? SAVED_FAVORITE_ALBUM_SORT_OPTIONS
    : SAVED_ALBUM_SORT_OPTIONS;
  const savedSort = offeredSort(savedSortOptions, grid.sortMode);
  const savedAlbums = useSavedAlbums(grid.typedQuery, savedSort, {
    favorites,
  });
  const saves = useSavedItems();
  const startQueue = useStartQueue();

  // A bare path, so expo-router resolves it inside the current tab group.
  const openAlbum = useCallback(
    (album: Album) => {
      const save = showSaved ? savedAlbums.savedAlbumFor(album) : undefined;
      router.push(
        save
          ? savedAlbumRoute(save)
          : {
              pathname: "/album/[ref]",
              params: albumRouteParams(album, undefined, album.artistMbid),
            },
      );
    },
    [router, showSaved, savedAlbums],
  );
  const { openAlbum: openActions } = useItemActions();
  const openAlbumActions = useCallback(
    (album: Album) => {
      const save = showSaved ? savedAlbums.savedAlbumFor(album) : undefined;
      openActions(save ? savedAlbumTarget(save) : libraryAlbumTarget(album));
    },
    [openActions, showSaved, savedAlbums],
  );
  const { readAndPlay, isLoading: songsLoading } = usePlayLibrarySongs();
  const shownAlbums = showSaved ? savedAlbums.albums : grid.items;
  const { params } = grid;
  // Every album shown, not only the pages loaded. Saves play their files, so
  // they play with no connection.
  const playFavorites = useCallback(
    (shuffled: boolean) => {
      if (showSaved) {
        const saveOf = new Map(saves.map((save) => [save.item.id, save]));
        const shownSaves = savedAlbums.albums.flatMap(
          (album) => saveOf.get(album.id) ?? [],
        );
        void startQueue(offlineQueue(shownSaves), FAVORITE_ALBUMS, {
          shuffled,
        });
        return;
      }
      void readAndPlay(
        async () => readAlbumsSongs(await readAllAlbums(params), queryClient),
        FAVORITE_ALBUMS,
        { shuffled },
      );
    },
    [
      showSaved,
      saves,
      savedAlbums.albums,
      startQueue,
      readAndPlay,
      params,
      queryClient,
    ],
  );
  const hasShownAlbums = shownAlbums.length > 0;
  const favoritesHeader = useMemo(
    () =>
      favorites && hasShownAlbums ? (
        <ListPlayRow
          title="Favorite Albums"
          underSearchBar
          disabled={songsLoading || (isOffline && !showSaved)}
          onPlay={() => playFavorites(false)}
          onShuffle={() => playFavorites(true)}
        />
      ) : undefined,
    [
      favorites,
      hasShownAlbums,
      songsLoading,
      isOffline,
      showSaved,
      playFavorites,
    ],
  );
  const genreHeader = useMemo(
    () =>
      genre ? (
        <ListPlayRow
          title={genre}
          underSearchBar
          disabled={songsLoading || isOffline}
          onPlay={() =>
            void readAndPlay(
              () => readFirstSongs({ genre }, "artist"),
              genreContext(genre),
              { shuffled: false },
            )
          }
          onShuffle={() =>
            void readAndPlay(
              () => readShuffleSongs({ genre }),
              genreContext(genre),
              { shuffled: true },
            )
          }
        />
      ) : undefined,
    [genre, songsLoading, isOffline, readAndPlay],
  );

  // A saved card is keyed by its save.
  const savedIdOf = (album: Album) =>
    showSaved ? album.id : albumSavedId(album);

  const { setShow, setStatus } = grid;
  const filterSections = useMemo(
    () => ({
      show: menuOptionSection<LibraryShow>(
        "Show",
        [
          // Offline, the server's lists can't load.
          { key: "all", label: "All Albums", disabled: isOffline },
          // Favorite Albums shows nothing else.
          ...(favorites
            ? []
            : [
                {
                  key: "favorites" as const,
                  label: "Favorites",
                  disabled: isOffline,
                },
              ]),
          ...(canShowSaved
            ? [{ key: "saved" as const, label: "Saved Offline" }]
            : []),
        ],
        showSaved ? "saved" : grid.show,
        setShow,
      ),
      status: statusSection(grid.status, setStatus, { disabled: showSaved }),
    }),
    [
      canShowSaved,
      favorites,
      isOffline,
      showSaved,
      grid.show,
      grid.status,
      setShow,
      setStatus,
    ],
  );

  return (
    <ReleaseGrid
      items={shownAlbums}
      isLoading={showSaved ? false : grid.isLoading}
      refreshing={showSaved ? false : grid.refreshing}
      onRefresh={grid.handleRefresh}
      sortMode={showSaved ? savedSort : grid.sortMode}
      onSortChange={grid.setSortMode}
      sortOptions={showSaved ? savedSortOptions : grid.sortOptions}
      searchQuery={showSaved ? grid.typedQuery : grid.settledQuery}
      onSearchChange={grid.setSearchQuery}
      hasUnderlyingItems={
        showSaved ? savedAlbums.hasSaves : grid.hasUnderlyingItems
      }
      emptyMessage={emptyMessage(favorites, showSaved)}
      emptyIcon={showSaved ? "saveOffline" : undefined}
      viewModeKey="library-albums"
      onEndReached={showSaved ? undefined : grid.loadMore}
      isFetchingNextPage={showSaved ? false : grid.isFetchingNextPage}
      filterSections={filterSections}
      filtered={showSaved || grid.show !== "all" || grid.status !== null}
      header={genreHeader ?? favoritesHeader}
      renderItem={(item) => (
        <AlbumCard
          album={item}
          onPress={() => openAlbum(item)}
          onLongPress={() => openAlbumActions(item)}
          fill
          showArtist
          savedId={savedIdOf(item)}
        />
      )}
      renderListItem={(item) => (
        <MediaRow
          imageType="album"
          mbid={item.mbid}
          coverUrl={item.coverUrl}
          title={item.albumName}
          subtitle={item.artistName || "Unknown Artist"}
          trailing={<SavedMark kind="album" id={savedIdOf(item)} />}
          onPress={() => openAlbum(item)}
          onLongPress={() => openAlbumActions(item)}
        />
      )}
      keyExtractor={(item) => item.id}
    />
  );
}

function emptyMessage(favorites: boolean, showSaved: boolean) {
  if (favorites) {
    return showSaved
      ? "None of your favorite albums are on this phone"
      : "No favorite albums to show";
  }
  return showSaved ? "No albums saved offline" : "No albums to show";
}
