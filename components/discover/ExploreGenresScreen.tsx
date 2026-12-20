import { useMemo, useState } from "react";
import { SectionList, StyleSheet, View } from "react-native";
import { AlbumCategorySkeleton } from "@/components/artist/AlbumCategorySkeleton";
import { EmptyState } from "@/components/library/EmptyState";
import { HeaderSearchBar } from "@/components/navigation/HeaderSearchBar";
import { MediaRow } from "@/components/ui/MediaRow";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { useExplore, usePlaylistDirectory } from "@/hooks/discover/use-explore";
import { useOpenExplore } from "@/hooks/discover/use-open-explore";
import { useColors } from "@/hooks/use-colors";
import { genresByLetter } from "@/lib/discover/explore";
import { ExploreTopicsSection } from "./ExploreTopicTiles";

/** Explore's top genres, then every genre in the catalog, A to Z. */
export function ExploreGenresScreen() {
  const colors = useColors();
  const open = useOpenExplore();
  const explore = useExplore();
  const directory = usePlaylistDirectory();
  const [text, setText] = useState("");
  const query = text.trim().toLowerCase();

  const sections = useMemo(
    () =>
      genresByLetter(
        (directory.data ?? []).filter((genre) =>
          genre.name.toLowerCase().includes(query),
        ),
      ),
    [directory.data, query],
  );
  const count = directory.data?.length ?? 0;

  let empty;
  if (directory.isPending) {
    empty = <AlbumCategorySkeleton />;
  } else if (directory.isLoadingError) {
    empty = (
      <EmptyState
        icon="warning"
        message="Couldn’t load genres"
        actionLabel="Try Again"
        onAction={() => void directory.refetch()}
      />
    );
  } else {
    empty = <EmptyState icon="genre" message="No matching genres" />;
  }

  return (
    <>
      <HeaderSearchBar
        onChangeText={(event) => setText(event.nativeEvent.text)}
        onCancelButtonPress={() => setText("")}
      />
      <SectionList
        sections={sections}
        keyExtractor={(genre) => genre.key}
        renderItem={({ item }) => (
          <MediaRow
            title={item.name}
            onPress={() => open.category(`genre-${item.key}`, item.name)}
          />
        )}
        renderSectionHeader={({ section }) => (
          <View style={[styles.letter, { backgroundColor: colors.background }]}>
            <SectionHeader title={section.title} />
          </View>
        )}
        ListHeaderComponent={
          query ? undefined : (
            <>
              <ExploreTopicsSection
                title="Top Genres"
                topics={explore.data?.genres ?? []}
                onPress={(topic) => open.category(topic.id, topic.name)}
              />
              {count > 0 ? (
                <View style={styles.allHeader}>
                  <SectionHeader title="All Genres" count={count} />
                </View>
              ) : null}
            </>
          )
        }
        ListEmptyComponent={empty}
        stickySectionHeadersEnabled={false}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 32,
  },
  allHeader: {
    paddingTop: 20,
  },
  letter: {
    paddingTop: 12,
  },
});
