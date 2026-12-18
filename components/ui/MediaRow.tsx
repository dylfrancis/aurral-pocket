import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { Fonts } from "@/constants/theme";
import type { CoverArtType } from "@/lib/types/library";
import { useColors } from "@/hooks/use-colors";

type MediaRowProps = {
  /** Omit for a row with no image. */
  imageType?: CoverArtType;
  mbid?: string | null;
  title: string;
  /** After the title, on its line, such as a Preview tag. */
  titleAccessory?: React.ReactNode;
  /** Tints the title while the player is on this row. */
  active?: boolean;
  subtitle?: string;
  /**
   * Before the subtitle, on its line, such as a song's ♥ and ↓. Given alone,
   * it makes that line by itself.
   */
  subtitleLeading?: React.ReactNode;
  /** A second caption line under the subtitle. */
  detail?: string;
  trailing?: React.ReactNode;
  /** Omitted with onLongPress, the row is only shown: no button, no press. */
  onPress?: () => void;
  onLongPress?: () => void;
  /** Loads the image from the server's artwork path. See CoverArtImage. */
  coverUrl?: string;
  /** Off for a row that acts in place instead of opening a screen. */
  showChevron?: boolean;
  /** Drawn in place of the cover, for art that comes from elsewhere. */
  image?: React.ReactNode;
  /** For a row picked from a list, which screen readers announce. */
  selected?: boolean;
};

const ARTIST_THUMB_SIZE = 48;
const ALBUM_THUMB_SIZE = 56;

// List row for search results and for screens whose grid cells are artwork
// cards.
export const MediaRow = React.memo(function MediaRow({
  imageType,
  mbid,
  title,
  titleAccessory,
  active = false,
  subtitle,
  subtitleLeading,
  detail,
  trailing,
  onPress,
  onLongPress,
  coverUrl,
  showChevron = true,
  image,
  selected,
}: MediaRowProps) {
  const colors = useColors();
  const thumbSize =
    imageType === "artist" ? ARTIST_THUMB_SIZE : ALBUM_THUMB_SIZE;
  const borderRadius = imageType === "artist" ? thumbSize / 2 : 6;

  const content = (
    <>
      {image ??
        (imageType &&
          (mbid || coverUrl ? (
            <CoverArtImage
              type={imageType}
              mbid={mbid ?? ""}
              coverUrl={coverUrl}
              size={thumbSize}
              borderRadius={borderRadius}
            />
          ) : (
            <View
              style={{
                width: thumbSize,
                height: thumbSize,
                borderRadius,
                backgroundColor: colors.card,
              }}
            />
          )))}

      <View style={styles.meta}>
        <View style={styles.titleLine}>
          <Text
            variant="body"
            numberOfLines={1}
            style={[
              styles.title,
              { color: active ? colors.brandStrong : colors.text },
            ]}
          >
            {title}
          </Text>
          {titleAccessory}
        </View>
        {(!!subtitle || !!subtitleLeading) && (
          <View style={styles.subtitleLine}>
            {subtitleLeading}
            <Text
              variant="caption"
              numberOfLines={1}
              style={[styles.subtitle, { color: colors.subtle }]}
            >
              {subtitle}
            </Text>
          </View>
        )}
        {!!detail && (
          <Text
            variant="caption"
            numberOfLines={1}
            style={{ color: colors.subtle }}
          >
            {detail}
          </Text>
        )}
      </View>

      {trailing}

      {showChevron && (
        <AppIcon name="chevronForward" size={16} color={colors.subtle} />
      )}
    </>
  );

  if (!onPress && !onLongPress) {
    return (
      <View style={[styles.container, { borderBottomColor: colors.separator }]}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.container,
        { borderBottomColor: colors.separator, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {content}
    </Pressable>
  );
});

/** The space a row leaves above and below its art. */
export const MEDIA_ROW_PADDING = 10;

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: MEDIA_ROW_PADDING,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    ...Fonts.medium,
    flexShrink: 1,
  },
  subtitleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  subtitle: {
    flexShrink: 1,
  },
});
