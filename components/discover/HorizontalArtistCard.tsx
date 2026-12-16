import React from "react";
import { StyleSheet, Pressable, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

export type HorizontalArtistCardProps = {
  mbid: string;
  name: string;
  subtitle?: string;
  isInLibrary?: boolean;
  onPress?: () => void;
  /** Opens the artist's actions. */
  onLongPress?: () => void;
  fill?: boolean;
  imageUrl?: string | null;
  /**
   * End the card at its text. Without, the text keeps room for two lines and
   * a subtitle, so every card in a Discover row ends at the same height.
   */
  fitText?: boolean;
};

export const ARTIST_CARD_WIDTH = 130;

function HorizontalArtistCardComponent({
  mbid,
  name,
  subtitle,
  isInLibrary,
  onPress,
  onLongPress,
  fill,
  imageUrl,
  fitText = false,
}: HorizontalArtistCardProps) {
  const colors = useColors();

  return (
    <Pressable
      style={({ pressed }) => [
        fill ? styles.cardFill : styles.card,
        { opacity: pressed ? 0.7 : 1 },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress}
    >
      <View style={styles.coverWrap}>
        <CoverArtImage
          type="artist"
          mbid={mbid}
          coverUrl={imageUrl}
          inLibrary={isInLibrary}
          size={fill ? "fill" : ARTIST_CARD_WIDTH}
        />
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
      <View style={[styles.info, !fitText && styles.infoFixed]}>
        <Text
          variant="body"
          style={[styles.name, { color: colors.text, ...Fonts.semiBold }]}
          numberOfLines={2}
        >
          {name}
        </Text>
        {!!subtitle && (
          <Text
            variant="caption"
            style={[styles.subtitle, { color: colors.subtle }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

export const HorizontalArtistCard = React.memo(HorizontalArtistCardComponent);

const styles = StyleSheet.create({
  card: {
    width: ARTIST_CARD_WIDTH,
  },
  cardFill: {
    flex: 1,
  },
  coverWrap: {
    position: "relative",
  },
  // On the circle's edge at the lower right, where a square's corner would
  // leave it floating outside the photo.
  badge: {
    position: "absolute",
    bottom: 8,
    right: 8,
    borderRadius: 999,
    padding: 2,
  },
  info: {
    paddingTop: 8,
    gap: 2,
    alignItems: "center",
  },
  infoFixed: {
    height: 60,
  },
  name: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: "center",
  },
});
