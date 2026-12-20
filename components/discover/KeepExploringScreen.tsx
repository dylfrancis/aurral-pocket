import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, View } from "react-native";
import { useItemActions } from "@/components/actions/item-actions-context";
import { AlbumCategorySkeleton } from "@/components/artist/AlbumCategorySkeleton";
import { EmptyState } from "@/components/library/EmptyState";
import { Button } from "@/components/ui/Button";
import { useExploreArtists } from "@/hooks/discover/use-explore-artists";
import { useLibraryLookup } from "@/hooks/search/use-library-lookup";
import { useColors } from "@/hooks/use-colors";
import { useGridColumns } from "@/hooks/use-grid-columns";
import { useOpenArtist } from "@/hooks/use-open-artist";
import {
  ARTIST_ROW_SIZE,
  KEEP_EXPLORING_PAGE_SIZE,
} from "@/lib/discover/explore";
import type { DiscoveryArtist } from "@/lib/types/search";
import { HorizontalArtistCard } from "./HorizontalArtistCard";

const EDGE_PADDING = 16;
const KEEP_EXPLORING_ROW_START = ARTIST_ROW_SIZE * 2;

const SPACER = "__spacer__" as const;

/** More artists, loading as you scroll: the end of For You's artist list. */
export function KeepExploringScreen() {
  const colors = useColors();
  const openArtist = useOpenArtist();
  const { openArtist: openActions } = useItemActions();
  const columns = useGridColumns(EDGE_PADDING * 2) + 1;
  const {
    artists,
    isLoading,
    isFetchingMore,
    canLoadMore,
    stalled,
    loadMore,
    isError,
    retry,
  } = useExploreArtists();
  const [limit, setLimit] = useState(
    KEEP_EXPLORING_ROW_START + KEEP_EXPLORING_PAGE_SIZE,
  );
  const shown = artists.slice(KEEP_EXPLORING_ROW_START, limit);
  const { isInLibrary } = useLibraryLookup(shown.map((artist) => artist.id));

  // Too few known artists to fill the page: fetch more until it's full.
  const short = artists.length < limit;
  useEffect(() => {
    if (short && !isLoading && !isFetchingMore && !stalled && canLoadMore) {
      loadMore();
    }
  }, [short, isLoading, isFetchingMore, stalled, canLoadMore, loadMore]);

  // The effect above then fetches whatever the new limit lacks.
  const onEndReached = () => {
    if (artists.length > limit || (!stalled && canLoadMore)) {
      setLimit((count) => count + KEEP_EXPLORING_PAGE_SIZE);
    }
  };

  const remainder = shown.length % columns;
  const cells: (DiscoveryArtist | typeof SPACER)[] =
    remainder === 0
      ? shown
      : [
          ...shown,
          ...Array.from({ length: columns - remainder }, () => SPACER),
        ];

  let empty;
  if (isLoading || isFetchingMore) {
    empty = (
      <View style={styles.loading}>
        <AlbumCategorySkeleton shape="circle" />
        <AlbumCategorySkeleton shape="circle" />
      </View>
    );
  } else if (stalled && canLoadMore) {
    empty = (
      <EmptyState
        icon="warning"
        message="Couldn’t load more artists"
        actionLabel="Try Again"
        onAction={loadMore}
      />
    );
  } else if (isError) {
    empty = (
      <EmptyState
        icon="warning"
        message="Couldn’t load artists"
        actionLabel="Try Again"
        onAction={() => void retry()}
      />
    );
  } else {
    empty = <EmptyState icon="artist" message="No more artists right now" />;
  }

  let footer;
  if (isFetchingMore) {
    footer = <ActivityIndicator style={styles.footer} color={colors.subtle} />;
  } else if (stalled && canLoadMore && shown.length > 0) {
    footer = (
      <View style={styles.footer}>
        <Button variant="inline" title="Keep Exploring" onPress={loadMore} />
      </View>
    );
  }

  return (
    <FlatList
      key={columns}
      data={cells}
      numColumns={columns}
      keyExtractor={(item, index) =>
        item === SPACER ? `spacer-${index}` : item.id || item.name
      }
      renderItem={({ item }) =>
        item === SPACER ? (
          <View style={styles.spacer} />
        ) : (
          <HorizontalArtistCard
            mbid={item.id}
            name={item.name}
            subtitle={item.matchedTags[0] || item.tags?.[0]}
            isInLibrary={isInLibrary(item.id)}
            fill
            onPress={() => openArtist({ mbid: item.id, name: item.name })}
            onLongPress={
              item.id
                ? () => openActions({ ref: item.id, name: item.name })
                : undefined
            }
          />
        )
      }
      columnWrapperStyle={styles.row}
      onEndReached={onEndReached}
      onEndReachedThreshold={1}
      ListEmptyComponent={empty}
      ListFooterComponent={footer}
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: EDGE_PADDING,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 16,
  },
  row: {
    gap: 10,
  },
  spacer: {
    flex: 1,
  },
  loading: {
    marginHorizontal: -EDGE_PADDING,
    gap: 16,
  },
  footer: {
    paddingVertical: 16,
    alignItems: "center",
  },
});
