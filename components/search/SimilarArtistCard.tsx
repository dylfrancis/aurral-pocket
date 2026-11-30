import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { Fonts } from "@/constants/theme";
import type { SimilarArtist } from "@/lib/types/search";
import { useColors } from "@/hooks/use-colors";

type SimilarArtistCardProps = {
  artist: SimilarArtist;
  isInLibrary: boolean;
  onPress: () => void;
  /** Opens the artist's actions. */
  onLongPress?: () => void;
};

const CARD_WIDTH = 130;
const IMAGE_SIZE = 100;

export const SimilarArtistCard = React.memo(function SimilarArtistCard({
  artist,
  isInLibrary,
  onPress,
  onLongPress,
}: SimilarArtistCardProps) {
  const colors = useColors();

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.container,
        { opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={styles.coverWrap}>
        <CoverArtImage type="artist" mbid={artist.id} size={IMAGE_SIZE} />
        {isInLibrary && (
          <View style={[styles.badge, { backgroundColor: colors.card }]}>
            <AppIcon
              name="done"
              size={18}
              color={colors.brand}
              accessibilityLabel="In Library"
            />
          </View>
        )}
      </View>
      <Text
        variant="body"
        numberOfLines={1}
        style={[styles.name, { color: colors.text }]}
      >
        {artist.name}
      </Text>
      {artist.match > 0 && (
        <Text variant="caption" style={{ color: colors.subtle }}>
          {artist.match}% match
        </Text>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  container: {
    width: CARD_WIDTH,
    alignItems: "center",
    gap: 6,
    marginRight: 12,
  },
  coverWrap: {
    position: "relative",
  },
  badge: {
    position: "absolute",
    top: 4,
    right: 4,
    borderRadius: 999,
    padding: 2,
  },
  name: {
    ...Fonts.medium,
    textAlign: "center",
    fontSize: 13,
  },
});
