import React from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import {
  TRACK_MENU_BUTTON_WIDTH,
  TrackMenuButton,
} from "@/components/library/TrackMenuButton";
import { useColors } from "@/hooks/use-colors";

type AlbumTrackRowProps = {
  /** Before the title: the track number, or a play button. */
  leading: React.ReactNode;
  title: string;
  /** Marks one of the album's popular tracks with a flame after its title. */
  popular?: boolean;
  /** Tints the title while the player or a clip is on this track. */
  active?: boolean;
  titleStyle?: StyleProp<TextStyle>;
  /** A second line under the title, such as the track's artist. */
  subtitle?: string;
  /**
   * Before the subtitle, on its line, such as a song's ♥ and ↓. Given alone,
   * it makes that line by itself.
   */
  subtitleLeading?: React.ReactNode;
  /** Under the title, such as a clip's progress. */
  below?: React.ReactNode;
  /** After the title, before the ⋯ button. */
  trailing?: React.ReactNode;
  /** Opens the track's actions. Omitted, the row shows no ⋯ button. */
  onMenuPress?: () => void;
  /**
   * Keeps the ⋯ button's room on a row without one, so its trailing icons
   * stay in a column with the rows that have it.
   */
  holdMenuSpace?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Fades a track that can't play right now. */
  dimmed?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
};

const POPULAR_LABEL = "Popular on this album";

/**
 * A row in an album's track list, shared by the Library album page and the
 * release page so their rows keep one inset.
 */
export function AlbumTrackRow({
  leading,
  title,
  popular = false,
  active = false,
  titleStyle,
  subtitle,
  subtitleLeading,
  below,
  trailing,
  onMenuPress,
  holdMenuSpace = false,
  onPress,
  onLongPress,
  dimmed = false,
  accessibilityRole,
  accessibilityLabel,
}: AlbumTrackRowProps) {
  const colors = useColors();
  const interactive = !!onPress || !!onLongPress;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!interactive}
      // A row with nothing to press and nothing to announce leaves screen
      // readers to reach the buttons inside it on their own.
      accessible={interactive || accessibilityLabel !== undefined}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={
        accessibilityLabel && popular
          ? `${accessibilityLabel}, ${POPULAR_LABEL}`
          : accessibilityLabel
      }
      style={({ pressed }) => [
        styles.row,
        subtitle || subtitleLeading ? styles.twoLineRow : null,
        { borderBottomColor: colors.separator },
        dimmed ? styles.dimmed : null,
        pressed && interactive ? { opacity: 0.6 } : null,
      ]}
    >
      {leading}
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text
            variant="body"
            numberOfLines={1}
            style={[
              styles.title,
              titleStyle,
              active && { color: colors.brandStrong },
            ]}
          >
            {title}
          </Text>
          {popular ? (
            <AppIcon
              name="popular"
              size={13}
              color={colors.subtle}
              accessibilityLabel={POPULAR_LABEL}
            />
          ) : null}
        </View>
        {subtitle || subtitleLeading ? (
          <View style={styles.subtitleLine}>
            {subtitleLeading}
            <Text variant="caption" numberOfLines={1} style={styles.subtitle}>
              {subtitle}
            </Text>
          </View>
        ) : null}
        {below}
      </View>
      {trailing}
      {onMenuPress ? (
        <TrackMenuButton trackName={title} onPress={onMenuPress} />
      ) : holdMenuSpace ? (
        <View style={styles.menuSpace} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  // Tighter, so a second line adds less height. Close to a playlist row's.
  twoLineRow: {
    paddingVertical: 10,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  // A step up from body text, which reads small in a list this roomy.
  title: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 22,
  },
  subtitleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  subtitle: {
    flexShrink: 1,
  },
  dimmed: {
    opacity: 0.4,
  },
  menuSpace: {
    width: TRACK_MENU_BUTTON_WIDTH,
  },
});
