import { PixelRatio, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import {
  NearCovers,
  RailScroll,
  useCoversNear,
} from "@/components/ui/LazyCovers";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Text } from "@/components/ui/Text";
import { Fonts, Radius } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { useContentWidth } from "@/hooks/use-side-insets";
import { serverImageSource } from "@/lib/api/client";
import type { ExploreTopic } from "@/lib/types/explore";

const COLUMNS = 2;
const GAP = 8;
const EDGE = 16;
const COVER_SIZE = 36;
const DECADE_COVER_SIZE = 54;

type TilesProps = {
  topics: readonly ExploreTopic[];
  /** Taller tiles with a bigger cover and the year in large type. */
  decades?: boolean;
  onPress: (topic: ExploreTopic) => void;
};

function TopicTile({
  topic,
  decades,
  onPress,
}: {
  topic: ExploreTopic;
  decades?: boolean;
  onPress: (topic: ExploreTopic) => void;
}) {
  const colors = useColors();
  const near = useCoversNear();
  const coverSize = decades ? DECADE_COVER_SIZE : COVER_SIZE;
  const source = near
    ? serverImageSource(topic.image, coverSize * PixelRatio.get())
    : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={topic.name}
      onPress={() => onPress(topic)}
      style={({ pressed }) => [
        styles.tile,
        decades ? styles.decadeTile : null,
        { backgroundColor: colors.card, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {source ? (
        <Image
          source={source}
          style={decades ? styles.decadeCover : styles.cover}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ) : null}
      <Text
        numberOfLines={decades ? 1 : 2}
        style={[
          decades ? styles.decadeName : styles.name,
          { color: colors.text },
        ]}
      >
        {topic.name}
      </Text>
    </Pressable>
  );
}

/**
 * Moods, genres or decades, each a name and a cover, in two rows that scroll
 * sideways with two columns filling the page at a time.
 */
export function ExploreTopicTiles({ topics, decades, onPress }: TilesProps) {
  const columnWidth = (useContentWidth() - EDGE * 2 - GAP) / COLUMNS;
  const columns = Array.from(
    { length: Math.ceil(topics.length / 2) },
    (_, index) => topics.slice(index * 2, index * 2 + 2),
  );
  return (
    <NearCovers>
      <RailScroll cardWidth={columnWidth} gap={GAP} snap>
        {columns.map((column) => (
          <View
            key={column[0].id}
            style={[styles.column, { width: columnWidth }]}
          >
            {column.map((topic) => (
              <TopicTile
                key={topic.id}
                topic={topic}
                decades={decades}
                onPress={onPress}
              />
            ))}
          </View>
        ))}
      </RailScroll>
    </NearCovers>
  );
}

type SectionProps = TilesProps & {
  title: string;
  onViewAll?: () => void;
};

export function ExploreTopicsSection({
  title,
  onViewAll,
  ...tiles
}: SectionProps) {
  if (tiles.topics.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title={title} onNavigate={onViewAll} />
      <ExploreTopicTiles {...tiles} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingTop: 12,
  },
  column: {
    gap: GAP,
  },
  tile: {
    height: 56,
    borderRadius: Radius.compact - 3,
    overflow: "hidden",
    paddingLeft: 10,
    paddingRight: 48,
    paddingTop: 8,
  },
  decadeTile: {
    height: 84,
    paddingRight: 10,
    paddingTop: 0,
    paddingBottom: 8,
    justifyContent: "flex-end",
  },
  name: {
    fontSize: 13,
    lineHeight: 16,
    ...Fonts.semiBold,
  },
  decadeName: {
    fontSize: 18,
    ...Fonts.bold,
  },
  cover: {
    position: "absolute",
    right: 6,
    top: 10,
    width: COVER_SIZE,
    height: COVER_SIZE,
    borderRadius: 6,
    transform: [{ rotate: "8deg" }],
  },
  decadeCover: {
    position: "absolute",
    right: 8,
    top: 8,
    width: DECADE_COVER_SIZE,
    height: DECADE_COVER_SIZE,
    borderRadius: 6,
    transform: [{ rotate: "8deg" }],
  },
});
