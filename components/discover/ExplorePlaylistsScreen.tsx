import { useEffect, useMemo, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { AlbumCategorySkeleton } from "@/components/artist/AlbumCategorySkeleton";
import { EmptyState } from "@/components/library/EmptyState";
import { HeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { LazyCoversPage, useLazyCoversPage } from "@/components/ui/LazyCovers";
import { useMadeForYouResponse } from "@/hooks/discover/use-editorial-playlists";
import {
  useCommunityPlaylists,
  useExplore,
  usePlaylistsForYou,
} from "@/hooks/discover/use-explore";
import type { ExploreCollection } from "@/hooks/discover/use-open-explore";
import { useColors } from "@/hooks/use-colors";
import { channelPicks, libraryMixes } from "@/lib/discover/explore";
import type { EditorialPlaylistSummary } from "@/lib/types/search";
import {
  ExplorePlaylistCard,
  PLAYLIST_GRID_GAP,
  PLAYLIST_GRID_PADDING,
  usePlaylistGridSize,
} from "./ExplorePlaylistGrid";

type Params = {
  name?: string;
  category?: string;
  section?: string;
  collection?: ExploreCollection;
};

type Source = {
  playlists: EditorialPlaylistSummary[];
  isPending: boolean;
  /** The first load failed, so there is nothing to list. */
  isError: boolean;
  refetch: () => void;
  /** The row's own name, once loaded. */
  title?: string;
};

function useSectionSource(
  category: string,
  section: string,
  enabled: boolean,
): Source {
  const explore = useExplore(category, section, { enabled });
  const page = explore.data;
  const community = useCommunityPlaylists({
    enabled: enabled && section === "picks",
  });
  const playlists = useMemo(() => {
    if (!page) return [];
    if (section === "picks") return channelPicks(page, community.data);
    return page.sections.find((s) => s.id === section)?.playlists ?? [];
  }, [page, section, community.data]);
  return {
    playlists,
    isPending: explore.isPending,
    isError: explore.isLoadingError,
    refetch: () => void explore.refetch(),
    title: page?.sections.find((s) => s.id === section)?.name,
  };
}

function useCollectionSource(
  collection: ExploreCollection | undefined,
): Source {
  const community = useCommunityPlaylists({
    enabled: collection === "community",
  });
  const madeForYou = useMadeForYouResponse();
  const forYou = usePlaylistsForYou("for-you", {
    enabled: collection === "for-you",
  });
  if (collection === "community") {
    return {
      playlists: community.data?.playlists ?? [],
      isPending: community.isPending,
      isError: community.isLoadingError,
      refetch: () => void community.refetch(),
    };
  }
  if (collection === "made-for-you") {
    return {
      playlists: libraryMixes(madeForYou.data),
      isPending: madeForYou.isPending,
      isError: madeForYou.isLoadingError,
      refetch: () => void madeForYou.refetch(),
    };
  }
  return {
    playlists: forYou.playlists,
    isPending: forYou.isLoading,
    isError: forYou.isError,
    refetch: () => void forYou.refetch(),
  };
}

const matches = (playlist: EditorialPlaylistSummary, query: string) =>
  playlist.name.toLowerCase().includes(query) ||
  Boolean(playlist.description?.toLowerCase().includes(query));

/** One Explore row, or a For You list, in full. */
export function ExplorePlaylistsScreen() {
  const colors = useColors();
  const navigation = useNavigation();
  const {
    category = "home",
    section,
    collection,
  } = useLocalSearchParams<Params>();
  const sectionSource = useSectionSource(category, section ?? "", !!section);
  const collectionSource = useCollectionSource(
    section ? undefined : collection,
  );
  const source = section ? sectionSource : collectionSource;
  const { columns, size } = usePlaylistGridSize();
  const [text, setText] = useState("");
  const query = text.trim().toLowerCase();
  const { page: coversPage, check: checkCovers } = useLazyCoversPage();

  useEffect(() => {
    if (source.title) navigation.setOptions({ title: source.title });
  }, [navigation, source.title]);

  const visible = useMemo(
    () =>
      query
        ? source.playlists.filter((playlist) => matches(playlist, query))
        : source.playlists,
    [source.playlists, query],
  );

  let empty;
  if (source.isPending) {
    empty = (
      <View style={styles.loading}>
        <AlbumCategorySkeleton />
        <AlbumCategorySkeleton />
      </View>
    );
  } else if (source.isError) {
    empty = (
      <EmptyState
        icon="warning"
        message="Couldn’t load playlists"
        actionLabel="Try Again"
        onAction={source.refetch}
      />
    );
  } else {
    empty = (
      <EmptyState
        icon="playlist"
        message={
          query ? "No matching playlists" : "No playlists here right now"
        }
      />
    );
  }

  return (
    <LazyCoversPage page={coversPage}>
      <HeaderSearchBar
        onChangeText={(event) => setText(event.nativeEvent.text)}
        onCancelButtonPress={() => setText("")}
      />
      <FlatList
        key={columns}
        data={visible}
        numColumns={columns}
        keyExtractor={(playlist) => `${playlist.provider}:${playlist.id}`}
        renderItem={({ item }) => (
          <ExplorePlaylistCard playlist={item} size={size} />
        )}
        columnWrapperStyle={columns > 1 ? styles.row : undefined}
        ListEmptyComponent={empty}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        onScroll={checkCovers}
        onScrollEndDrag={checkCovers}
        onMomentumScrollEnd={checkCovers}
        onContentSizeChange={checkCovers}
        scrollEventThrottle={100}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      />
    </LazyCoversPage>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: PLAYLIST_GRID_PADDING,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 16,
  },
  row: {
    gap: PLAYLIST_GRID_GAP,
  },
  loading: {
    marginHorizontal: -PLAYLIST_GRID_PADDING,
    gap: 16,
  },
});
