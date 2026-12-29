import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshControl,
  StyleSheet,
  View,
  type NativeSyntheticEvent,
} from "react-native";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import type { SearchBarTextEventData } from "react-native-screens";
import { Stack, useRouter } from "expo-router";
import { useScrollHeaderHeight } from "@/hooks/use-scroll-header-height";
import { useItemActions } from "@/components/actions/item-actions-context";
import {
  LIBRARY_ARTIST_SORT_OPTIONS,
  type LibraryArtistSortMode,
} from "@/components/library/AlbumSortPicker";
import { AlphabetIndex } from "@/components/library/AlphabetIndex";
import { ArtistCard } from "@/components/library/ArtistCard";
import {
  filterMenu,
  sortMenu,
  statusSection,
} from "@/components/library/LibraryListMenus";
import { MediaRow } from "@/components/ui/MediaRow";
import {
  menuOptionSection,
  type MenuOption,
} from "@/components/ui/MenuOptions";
import {
  GRID_EDGE_PADDING,
  GridCell,
  gridListStyles,
} from "@/components/ui/GridCell";
import { EmptyState } from "@/components/library/EmptyState";
import { NO_SCROLL_ANCHOR } from "@/components/library/ReleaseGrid";
import { useLibraryArtistsSuspense } from "@/hooks/library/use-library-artists";
import {
  offeredSort,
  sortsFor,
  useLibraryView,
  type LibraryShow,
} from "@/hooks/library/use-library-view";
import { useGridListView } from "@/hooks/use-grid-list-view";
import { HeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { nativeIcon } from "@/constants/icons";
import { buildLetterIndex, type LetterIndexEntry } from "@/lib/alphabet-index";
import { artistRouteId } from "@/lib/library-read";
import {
  artistServerSort,
  artistSortForFavorites,
  newShuffleSeed,
  shuffleRank,
} from "@/lib/library-sorts";
import { stripArticle } from "@/lib/strings";
import type { Artist } from "@/lib/types/library";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { useOpenArtist } from "@/hooks/use-open-artist";
import { useColors } from "@/hooks/use-colors";

const nameCollator = new Intl.Collator();
const byName = (a: Artist, b: Artist) =>
  nameCollator.compare(stripArticle(a.artistName), stripArticle(b.artistName));

/** Milliseconds since the epoch, or null when the server sent no usable date. */
function addedTime(artist: Artist): number | null {
  if (!artist.addedAt) return null;
  const time = new Date(artist.addedAt).getTime();
  return Number.isNaN(time) ? null : time;
}

const ARTIST_SORTS = LIBRARY_ARTIST_SORT_OPTIONS.map((option) => option.key);
const ARTIST_SHOWS: LibraryShow[] = ["all", "favorites"];
const SHOW_OPTIONS: MenuOption<LibraryShow>[] = [
  { key: "all", label: "All Artists" },
  { key: "favorites", label: "Favorites" },
];

/**
 * Every artist in the library, or with `favorites`, every favorite artist,
 * opened on the order of the Favorites row it came from.
 */
export function LibraryArtistsScreen({
  favorites = false,
  openedSort,
}: {
  favorites?: boolean;
  /** The Favorites sort the row was in. */
  openedSort?: string;
}) {
  const router = useRouter();
  const colors = useColors();
  const { view, setSort, setShow, setStatus } = useLibraryView(
    favorites ? "favorite-artists" : "library-artists",
    ARTIST_SORTS,
    ARTIST_SHOWS,
    favorites ? artistSortForFavorites(openedSort) : undefined,
  );
  const favoritesOnly = favorites || view.show === "favorites";
  const sortOptions = useMemo(
    () =>
      sortsFor(
        LIBRARY_ARTIST_SORT_OPTIONS,
        favoritesOnly ? "favorites" : "all",
      ),
    [favoritesOnly],
  );
  const sortMode = offeredSort(sortOptions, view.sort);
  // Favorite Artists has no Show to narrow it.
  const isFiltered =
    (!favorites && view.show !== "all") || view.status !== null;
  // Recently Played and Most Played leave out what hasn't been played.
  const narrowed = isFiltered || sortMode === "played" || sortMode === "plays";
  const { data: artists, refetch } = useLibraryArtistsSuspense({
    sort: artistServerSort(sortMode),
    status: view.status,
    favorite: favoritesOnly,
  });

  const [searchQuery, setSearchQuery] = useState("");
  // Picking Random again deals a new order.
  const [shuffleSeed, setShuffleSeed] = useState(newShuffleSeed);
  const chooseSort = useCallback(
    (mode: LibraryArtistSortMode) => {
      if (mode === "random") setShuffleSeed(newShuffleSeed());
      setSort(mode);
    },
    [setSort],
  );
  const { isGrid, numColumns, viewMenuSection } = useGridListView(
    "library-artists",
    "grid",
  );
  const listRef = useRef<FlashListRef<Artist>>(null);
  const previousSort = useRef(sortMode);
  useEffect(() => {
    if (previousSort.current === sortMode) return;
    previousSort.current = sortMode;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [sortMode]);
  const handleSearchChange = useCallback(
    (event: NativeSyntheticEvent<SearchBarTextEventData>) =>
      setSearchQuery(event.nativeEvent.text),
    [],
  );

  const searchMatches = useMemo(() => {
    if (!searchQuery) return artists;
    const query = searchQuery.toLowerCase();
    return artists.filter((a) => a.artistName.toLowerCase().includes(query));
  }, [artists, searchQuery]);

  const sorted = useMemo(() => {
    const list = [...searchMatches];
    switch (sortMode) {
      case "alpha":
        return list.sort(byName);
      case "recent":
        // The canonical read path records no added date, so every artist can
        // sort as undated. Undated artists go last in alphabetical order, so
        // the list stays stable instead of showing the server's own order.
        return list.sort((a, b) => {
          const left = addedTime(a);
          const right = addedTime(b);
          if (left === right) return byName(a, b);
          if (left === null) return 1;
          if (right === null) return -1;
          return right - left;
        });
      case "albums":
        return list.sort(
          (a, b) => b.statistics.albumCount - a.statistics.albumCount,
        );
      case "random":
        return list.sort(
          (a, b) =>
            shuffleRank(shuffleSeed, a.id) - shuffleRank(shuffleSeed, b.id),
        );
      // The server's order.
      case "played":
      case "plays":
      case "released":
      case "favorited":
        return list;
    }
  }, [searchMatches, sortMode, shuffleSeed]);

  const letterIndex = useMemo(() => {
    if (sortMode !== "alpha") return [];
    return buildLetterIndex(sorted.map((artist) => artist.artistName));
  }, [sorted, sortMode]);

  // Scroll targets subtract the header height because contentOffset 0 sits
  // under the translucent header. Jumps use getLayout + scrollToOffset (one
  // native call) instead of scrollToIndex, whose multi-step render loop lags
  // behind a fast scrub. requestAnimationFrame coalesces crossings so at most
  // one jump lands per frame, and the newest letter wins.
  const headerHeight = useScrollHeaderHeight();
  const pendingEntry = useRef<LetterIndexEntry | null>(null);
  const scrollScheduled = useRef(false);
  const handleLetterSelect = useCallback(
    (entry: LetterIndexEntry) => {
      pendingEntry.current = entry;
      if (scrollScheduled.current) return;
      scrollScheduled.current = true;
      requestAnimationFrame(() => {
        scrollScheduled.current = false;
        const target = pendingEntry.current;
        const list = listRef.current;
        if (!target || !list) return;
        if (target.index === 0) {
          list.scrollToOffset({ offset: -headerHeight, animated: false });
          return;
        }
        const layout = list.getLayout(target.index);
        if (!layout) {
          list.scrollToIndex({
            index: target.index,
            animated: false,
            viewOffset: -headerHeight,
          });
          return;
        }
        const maxOffset = Math.max(
          0,
          list.getChildContainerDimensions().height -
            list.getWindowSize().height,
        );
        list.scrollToOffset({
          offset: Math.min(
            layout.y + GRID_EDGE_PADDING - headerHeight,
            maxOffset,
          ),
          animated: false,
        });
      });
    },
    [headerHeight],
  );

  const { refreshing, onRefresh } = usePullToRefresh(
    refetch,
    "Couldn't refresh library",
  );

  const openArtistPage = useOpenArtist();
  const openArtist = useCallback(
    (artist: Artist) =>
      openArtistPage({
        mbid: artistRouteId(artist),
        name: artist.artistName,
        coverUrl: artist.coverUrl,
      }),
    [openArtistPage],
  );
  const { openArtist: openActions } = useItemActions();
  const openArtistActions = useCallback(
    (artist: Artist) =>
      openActions({
        ref: artistRouteId(artist),
        name: artist.artistName,
        coverUrl: artist.coverUrl,
      }),
    [openActions],
  );

  const renderItem = useCallback(
    ({ item }: { item: Artist }) => {
      if (!isGrid) {
        const { albumCount } = item.statistics;
        return (
          <MediaRow
            imageType="artist"
            mbid={item.mbid}
            coverUrl={item.coverUrl}
            title={item.artistName}
            subtitle={`${albumCount} ${albumCount === 1 ? "album" : "albums"}`}
            onPress={() => openArtist(item)}
            onLongPress={() => openArtistActions(item)}
          />
        );
      }
      return (
        <GridCell>
          <ArtistCard
            artist={item}
            onPress={() => openArtist(item)}
            onLongPress={() => openArtistActions(item)}
          />
        </GridCell>
      );
    },
    [openArtist, openArtistActions, isGrid],
  );

  return (
    <>
      <HeaderSearchBar onChangeText={handleSearchChange} />
      <Stack.Toolbar placement="right">
        {favorites ? null : (
          <Stack.Toolbar.Button
            icon={nativeIcon("block")}
            accessibilityLabel="Blocklist"
            onPress={() => router.push("/blocklist")}
          >
            Blocklist
          </Stack.Toolbar.Button>
        )}
        {sortMenu(sortOptions, sortMode, chooseSort)}
        {filterMenu(
          {
            show: favorites
              ? undefined
              : menuOptionSection("Show", SHOW_OPTIONS, view.show, setShow),
            status: statusSection(view.status, setStatus),
            view: viewMenuSection,
          },
          isFiltered,
        )}
      </Stack.Toolbar>
      <View style={styles.listWrapper}>
        <FlashList
          key={isGrid ? "grid" : "list"}
          ref={listRef}
          data={sorted}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          numColumns={numColumns}
          // The native scrollTo command clamps negative offsets to the raw
          // contentInset (0), which blocks jumps into the adjusted header
          // inset; this prop disables that clamp.
          scrollToOverflowEnabled
          // A filter swaps the whole list; see NO_SCROLL_ANCHOR.
          maintainVisibleContentPosition={NO_SCROLL_ANCHOR}
          ListEmptyComponent={
            <EmptyState
              message={
                narrowed
                  ? "No artists to show"
                  : favorites
                    ? "Add artists to your favorites to find them here"
                    : "Your library is empty"
              }
            />
          }
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{
            // Rows carry their own horizontal padding; only the grid needs
            // it on the container. paddingTop stays in both modes because
            // the letter-jump offset math adds GRID_EDGE_PADDING.
            ...(isGrid ? gridListStyles.grid : gridListStyles.rows),
            backgroundColor: colors.background,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.brand}
            />
          }
        />
        {letterIndex.length > 0 && (
          <AlphabetIndex entries={letterIndex} onSelect={handleLetterSelect} />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  listWrapper: {
    flex: 1,
  },
});
