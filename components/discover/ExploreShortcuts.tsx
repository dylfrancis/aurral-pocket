import {
  PixelRatio,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Text } from "@/components/ui/Text";
import { Fonts, Radius } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { serverImageSource } from "@/lib/api/client";
import { playlistHighlights } from "@/lib/discover/explore";
import type { ExplorePage } from "@/lib/types/explore";

const COVER_SIZE = 50;

export type ExploreShortcut = {
  /** The Explore page it opens. */
  category: string;
  name: string;
  images: readonly (string | null)[];
};

/**
 * With Aurral's editorial catalog: Moods, Genres, Scenes, Labels and Decades.
 * Without it, as on the web: Playlists, Genres and Decades.
 */
export function exploreShortcuts(
  page: ExplorePage | null | undefined,
): ExploreShortcut[] {
  if (page?.hasEditorialCatalog) {
    return [
      {
        category: "moods",
        name: "Moods",
        images: page.moods.map((t) => t.image),
      },
      {
        category: "genres",
        name: "Genres",
        images: page.genres.map((t) => t.image),
      },
      {
        category: "scenes",
        name: "Scenes",
        images: page.scenes.map((t) => t.image),
      },
      {
        category: "labels",
        name: "Labels",
        images: page.labels.map((t) => t.image),
      },
      {
        category: "decades",
        name: "Decades",
        images: page.decades.map((t) => t.image),
      },
    ];
  }
  return [
    {
      category: "playlists",
      name: "Playlists",
      images: page
        ? playlistHighlights(page.sections, page.forYou).map(
            (playlist) => playlist.artworkUrl,
          )
        : [],
    },
    {
      category: "genres",
      name: "Genres",
      images: page?.genres.map((t) => t.image) ?? [],
    },
    {
      category: "decades",
      name: "Decades",
      images: page?.decades.map((t) => t.image) ?? [],
    },
  ];
}

const FAN = [
  { left: 0, top: 10, rotate: "-12deg" },
  { left: 22, top: 3, rotate: "-2deg" },
  { left: 44, top: 7, rotate: "10deg" },
] as const;

function ShortcutCard({
  shortcut,
  onPress,
}: {
  shortcut: ExploreShortcut;
  onPress: () => void;
}) {
  const colors = useColors();
  const covers = [...new Set(shortcut.images.filter(Boolean))].slice(0, 3);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={shortcut.name}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.card, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={styles.fan}>
        {covers.map((image, index) => {
          const source = serverImageSource(
            image,
            COVER_SIZE * PixelRatio.get(),
          );
          const place = FAN[index];
          return source && place ? (
            <Image
              key={image}
              source={source}
              contentFit="cover"
              cachePolicy="memory-disk"
              style={[
                styles.cover,
                {
                  left: place.left,
                  top: place.top,
                  transform: [{ rotate: place.rotate }],
                },
              ]}
            />
          ) : null;
        })}
      </View>
      <Text style={[styles.name, { color: colors.text }]}>{shortcut.name}</Text>
    </Pressable>
  );
}

export function ExploreShortcuts({
  page,
  onOpen,
}: {
  page: ExplorePage | null | undefined;
  onOpen: (shortcut: ExploreShortcut) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.list}
    >
      {exploreShortcuts(page).map((shortcut) => (
        <ShortcutCard
          key={shortcut.category}
          shortcut={shortcut}
          onPress={() => onOpen(shortcut)}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 10,
  },
  card: {
    width: 150,
    height: 92,
    borderRadius: Radius.compact,
    overflow: "hidden",
  },
  fan: {
    position: "absolute",
    right: -6,
    top: 6,
    width: 96,
    height: 64,
  },
  cover: {
    position: "absolute",
    width: COVER_SIZE,
    height: COVER_SIZE,
    borderRadius: 6,
  },
  name: {
    position: "absolute",
    left: 11,
    bottom: 9,
    fontSize: 15,
    ...Fonts.bold,
  },
});
