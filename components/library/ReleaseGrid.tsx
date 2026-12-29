import React, { useCallback, useEffect, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  View,
  type NativeSyntheticEvent,
} from "react-native";
import type { IconKey } from "@/constants/icons";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import type { SearchBarTextEventData } from "react-native-screens";
import { Stack } from "expo-router";
import {
  type AlbumSortMode,
  type SortOption,
} from "@/components/library/AlbumSortPicker";
import { EmptyState } from "@/components/library/EmptyState";
import {
  filterMenu,
  sortMenu,
  type FilterSections,
} from "@/components/library/LibraryListMenus";
import {
  GRID_EDGE_PADDING,
  GridCell,
  gridListStyles,
} from "@/components/ui/GridCell";
import {
  FILTER_MENU_ICON,
  menuOptionActions,
  menuOptionSection,
} from "@/components/ui/MenuOptions";
import { SINGLE_OR_EP_TYPES, type SingleOrEpType } from "@/lib/release-groups";
import { useGridListView } from "@/hooks/use-grid-list-view";
import { HeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { MEDIA_ROW_PADDING } from "@/components/ui/MediaRow";
import { useColors } from "@/hooks/use-colors";

const DRAW_DISTANCE = 800;

/**
 * FlashList keeps the first visible row in place when the data changes. A new
 * sort, filter or search first shows the old rows, so the new ones would open
 * scrolled to wherever that row landed, under the header. Pages only ever add
 * rows at the end, which needs no anchor.
 */
export const NO_SCROLL_ANCHOR = { disabled: true } as const;

type ReleaseGridProps<T, SortKey extends string> = {
  items: T[];
  isLoading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  sortMode: SortKey;
  onSortChange: (mode: SortKey) => void;
  sortOptions: SortOption<SortKey>[];
  searchQuery: string;
  onSearchChange: (query: string) => void;
  hasUnderlyingItems: boolean;
  emptyMessage: string;
  emptyIcon?: IconKey;
  noMatchesIcon?: "search";
  /** Omit for items with no artwork: rows only, with no grid or list choice. */
  renderItem?: (item: T) => React.ReactElement;
  renderListItem: (item: T) => React.ReactElement;
  keyExtractor: (item: T) => string;
  bottomSheet?: React.ReactNode;
  /** Where the grid or list choice is stored. Artist pages share the default. */
  viewModeKey?: string;
  /** For a paged list: ask for the next page as the user nears the end. */
  onEndReached?: () => void;
  /** Shows a spinner under the last row while the next page loads. */
  isFetchingNextPage?: boolean;
  /**
   * The filter menu's Show section, from menuOptionSection, shown under Sort
   * By in the one menu. Memoize it: a new element rebuilds the native header.
   */
  showSection?: React.ReactElement;
  /**
   * Singles & EPs' Type section, above Show in the one menu. Omit where the
   * list holds one kind.
   */
  releaseType?: SingleOrEpType;
  onReleaseTypeChange?: (type: SingleOrEpType) => void;
  /**
   * Show and Status sections, from menuOptionSection, for separate Sort and
   * Filter buttons, with View in Filter. Memoize them as `showSection`.
   */
  filterSections?: Omit<FilterSections, "view">;
  /** Whether Show or Status narrows the list, which the Filter icon marks. */
  filtered?: boolean;
  /** Drawn above the first row, across the full width. */
  header?: React.ReactElement;
};

export function ReleaseGrid<T, SortKey extends string = AlbumSortMode>({
  items,
  isLoading,
  refreshing,
  onRefresh,
  sortMode,
  onSortChange,
  sortOptions,
  searchQuery,
  onSearchChange,
  hasUnderlyingItems,
  emptyMessage,
  emptyIcon = "album",
  renderItem,
  renderListItem,
  keyExtractor,
  bottomSheet,
  viewModeKey = "artist-releases",
  onEndReached,
  isFetchingNextPage = false,
  showSection,
  releaseType,
  onReleaseTypeChange,
  filterSections,
  filtered = false,
  header,
}: ReleaseGridProps<T, SortKey>) {
  const colors = useColors();
  const view = useGridListView(viewModeKey, "grid");
  const hasGrid = !!renderItem;
  const isGrid = hasGrid && view.isGrid;
  const listRef = useRef<FlashListRef<T>>(null);
  const previousSort = useRef(sortMode);
  useEffect(() => {
    if (previousSort.current === sortMode) return;
    previousSort.current = sortMode;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [sortMode]);

  // Stack.SearchBar and Stack.Toolbar rebuild the native header when a prop's
  // identity changes, and a rebuild can drop the Android search icon. Stable
  // handlers and a memoized toolbar keep typing from causing one.
  const handleSearchChange = useCallback(
    (event: NativeSyntheticEvent<SearchBarTextEventData>) =>
      onSearchChange(event.nativeEvent.text),
    [onSearchChange],
  );
  const handleSearchCancel = useCallback(
    () => onSearchChange(""),
    [onSearchChange],
  );
  const toolbar = useMemo(() => {
    const viewSection = hasGrid ? view.viewMenuSection : undefined;
    if (filterSections) {
      return (
        <Stack.Toolbar placement="right">
          {sortMenu(sortOptions, sortMode, onSortChange)}
          {filterMenu({ ...filterSections, view: viewSection }, filtered)}
        </Stack.Toolbar>
      );
    }
    const sortActions = menuOptionActions(sortOptions, sortMode, onSortChange);
    const typeSection =
      releaseType && onReleaseTypeChange
        ? menuOptionSection(
            "Type",
            SINGLE_OR_EP_TYPES,
            releaseType,
            onReleaseTypeChange,
          )
        : undefined;
    const hasFilters = !!(typeSection || showSection);
    return (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon={FILTER_MENU_ICON}
          title={hasFilters ? "Filters" : "Sort By"}
        >
          {hasFilters ? (
            <Stack.Toolbar.Menu inline title="Sort By">
              {sortActions}
            </Stack.Toolbar.Menu>
          ) : (
            sortActions
          )}
          {typeSection}
          {showSection}
          {viewSection}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    );
  }, [
    sortOptions,
    sortMode,
    onSortChange,
    showSection,
    releaseType,
    onReleaseTypeChange,
    filterSections,
    filtered,
    hasGrid,
    view.viewMenuSection,
  ]);

  if (isLoading) {
    return (
      <View
        style={[
          gridListStyles.grid,
          {
            flex: 1,
            justifyContent: "center",
            backgroundColor: colors.background,
          },
        ]}
      >
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  const trimmedQuery = searchQuery.trim();
  const hasQuery = trimmedQuery.length > 0;
  const showNoMatches = hasUnderlyingItems && hasQuery && items.length === 0;
  const showNoUnderlying = !hasUnderlyingItems && items.length === 0;

  const emptyComponent = showNoMatches ? (
    <EmptyState
      icon="search"
      message={`No results matching “${trimmedQuery}”`}
    />
  ) : showNoUnderlying ? (
    <EmptyState icon={emptyIcon} message={emptyMessage} />
  ) : null;

  return (
    <>
      <HeaderSearchBar
        onChangeText={handleSearchChange}
        onCancelButtonPress={handleSearchCancel}
      />
      {toolbar}
      <FlashList
        key={isGrid ? "grid" : "list"}
        ref={listRef}
        data={items}
        renderItem={({ item }) =>
          renderItem && isGrid ? (
            <GridCell>{renderItem(item)}</GridCell>
          ) : (
            renderListItem(item)
          )
        }
        keyExtractor={keyExtractor}
        numColumns={isGrid ? view.numColumns : 1}
        ListHeaderComponent={header}
        // Across the full width from the top, as on a page with no grid: the
        // grid's padding is for its cards. Above a list it takes back the
        // first row's own padding, so the header is as far from its art as
        // from what sits above it.
        ListHeaderComponentStyle={
          isGrid ? styles.gridHeader : styles.listHeader
        }
        ListEmptyComponent={emptyComponent}
        onEndReached={onEndReached}
        // Two screens, not half a screen, so a fast scroll rarely outruns
        // the next page.
        onEndReachedThreshold={2}
        // Covers start loading before cells scroll in. About ten more ~1 MB
        // decoded covers in memory than FlashList's default of 250.
        drawDistance={DRAW_DISTANCE}
        maintainVisibleContentPosition={NO_SCROLL_ANCHOR}
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator color={colors.brand} style={styles.footer} />
          ) : null
        }
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        contentContainerStyle={{
          ...(isGrid ? gridListStyles.grid : gridListStyles.rows),
          backgroundColor: colors.background,
        }}
      />

      {bottomSheet}
    </>
  );
}

const styles = StyleSheet.create({
  footer: {
    paddingVertical: GRID_EDGE_PADDING * 2,
  },
  gridHeader: {
    marginTop: -GRID_EDGE_PADDING,
    marginHorizontal: -GRID_EDGE_PADDING,
  },
  listHeader: {
    marginTop: -GRID_EDGE_PADDING,
    marginBottom: -MEDIA_ROW_PADDING,
  },
});
