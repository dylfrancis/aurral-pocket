import React from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
} from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Separator } from "@/components/ui/Separator";
import { Text } from "@/components/ui/Text";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { TrackTitle } from "@/components/ui/TrackTitle";
import { UNPLAYABLE_OPACITY } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

type AlbumTrackRowProps = {
  /** Before the title: the track number. */
  leading: React.ReactNode;
  title: string;
  /** Marks one of the album's popular tracks with a flame after its title. */
  popular?: boolean;
  /** After the title, on its line, such as a Preview tag. */
  titleAccessory?: React.ReactNode;
  /** Tints the title while the player is on this track. */
  active?: boolean;
  /** A second line under the title, such as the track's artist. */
  subtitle?: string;
  /**
   * Before the subtitle, on its line, such as a song's ♥ and ↓. Given alone,
   * it makes that line by itself.
   */
  subtitleLeading?: React.ReactNode;
  /** After the title, before the ⋯ button. */
  trailing?: React.ReactNode;
  /** Opens the track's actions. Omitted, the row shows no ⋯ button. */
  onMenuPress?: () => void;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Fades a track that can't play right now. */
  dimmed?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
};

/** The row's side padding, which its line keeps to as well. */
const ROW_INSET = 16;

const POPULAR_LABEL = "Popular on this album";

/**
 * A row in an album's track list, shared by the Library album page and the
 * release page so their rows keep one inset.
 */
export function AlbumTrackRow({
  leading,
  title,
  popular = false,
  titleAccessory,
  active = false,
  subtitle,
  subtitleLeading,
  trailing,
  onMenuPress,
  onPress,
  onLongPress,
  dimmed = false,
  accessibilityRole,
  accessibilityLabel,
}: AlbumTrackRowProps) {
  const colors = useColors();
  const interactive = !!onPress || !!onLongPress;

  return (
    <>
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
          dimmed ? styles.dimmed : null,
          pressed && interactive ? { opacity: 0.6 } : null,
        ]}
      >
        {leading}
        <View style={styles.body}>
          <View style={styles.titleLine}>
            <TrackTitle title={title} isCurrent={active} style={styles.title} />
            {popular ? (
              <AppIcon
                name="popular"
                size={13}
                color={colors.subtle}
                accessibilityLabel={POPULAR_LABEL}
              />
            ) : null}
            {titleAccessory}
          </View>
          {subtitle || subtitleLeading ? (
            <View style={styles.subtitleLine}>
              {subtitleLeading}
              <Text variant="caption" numberOfLines={1} style={styles.subtitle}>
                {subtitle}
              </Text>
            </View>
          ) : null}
        </View>
        {trailing}
        {onMenuPress ? (
          <TrackMenuButton trackName={title} onPress={onMenuPress} />
        ) : null}
      </Pressable>
      <Separator style={styles.separator} />
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: ROW_INSET,
    gap: 8,
  },
  separator: {
    marginHorizontal: ROW_INSET,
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
    opacity: UNPLAYABLE_OPACITY,
  },
});
