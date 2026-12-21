import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { CircleButton } from "@/components/ui/CircleButton";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

export const PLAY_ROW_HEIGHT = 50;

type PlayProps = {
  title: string;
  disabled?: boolean;
  onPlay: () => void;
  onShuffle: () => void;
};

/**
 * Shuffle, Play and the page's own action as round buttons around a Play
 * pill. With no action, such as an album that can't be favorited, Play and
 * Shuffle are two equal pills instead, so Play never sits beside an empty
 * slot.
 */
export function PlayRow({
  children,
  ...play
}: PlayProps & {
  /** The page's own action: a CircleButton the size of the row. */
  children?: ReactNode;
}) {
  const colors = useColors();
  const { title, disabled, onPlay, onShuffle } = play;

  if (children == null || children === false) {
    return (
      <View style={[styles.row, styles.fullWidth]}>
        <PlayShufflePills {...play} />
      </View>
    );
  }

  return (
    <View style={[styles.row, styles.circles]}>
      <CircleButton
        icon="shuffle"
        size={PLAY_ROW_HEIGHT}
        accessibilityLabel={`Shuffle ${title}`}
        onPress={onShuffle}
        disabled={disabled}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Play ${title}`}
        onPress={onPlay}
        disabled={disabled}
        style={({ pressed }) => [
          styles.playButton,
          {
            backgroundColor: colors.brand,
            opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
          },
        ]}
      >
        <AppIcon name="play" size={18} color={colors.buttonPrimaryText} />
        <Text
          variant="body"
          style={[styles.playLabel, { color: colors.buttonPrimaryText }]}
        >
          Play
        </Text>
      </Pressable>
      {children}
    </View>
  );
}

/**
 * Play and Shuffle as two equal pills, filling the width they're given. Pages
 * and the long-press sheets share them, so they always match.
 */
export function PlayShufflePills({
  title,
  disabled,
  onPlay,
  onShuffle,
}: PlayProps) {
  return (
    <View style={styles.pills}>
      <Pill
        icon="play"
        label="Play"
        accessibilityLabel={`Play ${title}`}
        primary
        disabled={disabled}
        onPress={onPlay}
      />
      <Pill
        icon="shuffle"
        label="Shuffle"
        accessibilityLabel={`Shuffle ${title}`}
        disabled={disabled}
        onPress={onShuffle}
      />
    </View>
  );
}

function Pill({
  icon,
  label,
  accessibilityLabel,
  primary = false,
  disabled,
  onPress,
}: {
  icon: IconKey;
  label: string;
  accessibilityLabel: string;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const foreground = primary ? colors.buttonPrimaryText : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: primary ? colors.brand : colors.surfaceMid,
          opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <AppIcon name={icon} size={18} color={foreground} />
      <Text variant="body" style={[styles.playLabel, { color: foreground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  // The pills share the row's width, so a parent that centers its children
  // must not shrink it.
  fullWidth: {
    alignSelf: "stretch",
  },
  circles: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  playButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: PLAY_ROW_HEIGHT * 3,
    height: PLAY_ROW_HEIGHT,
    borderRadius: PLAY_ROW_HEIGHT / 2,
    borderCurve: "continuous",
  },
  playLabel: {
    ...Fonts.semiBold,
  },
  pills: {
    flexDirection: "row",
    gap: 12,
  },
  pill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: PLAY_ROW_HEIGHT,
    borderRadius: PLAY_ROW_HEIGHT / 2,
    borderCurve: "continuous",
  },
});
