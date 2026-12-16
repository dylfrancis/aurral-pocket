import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { PLAY_ROW_HEIGHT } from "@/components/ui/PlayRow";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

/**
 * Play and Shuffle as two equal pills, for a list with no action of its own
 * to sit beside Play, as an album's heart does in PlayRow.
 */
export function ListPlayRow({
  title,
  disabled,
  onPlay,
  onShuffle,
  style,
}: {
  title: string;
  disabled?: boolean;
  onPlay: () => void;
  onShuffle: () => void;
  /** Overrides the row's padding, for a list whose next row brings its own. */
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.row, style]}>
      <PillButton
        icon="play"
        label="Play"
        accessibilityLabel={`Play ${title}`}
        primary
        disabled={disabled}
        onPress={onPlay}
      />
      <PillButton
        icon="shuffle"
        label="Shuffle"
        accessibilityLabel={`Shuffle ${title}`}
        disabled={disabled}
        onPress={onShuffle}
      />
    </View>
  );
}

function PillButton({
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
      <Text variant="body" style={[styles.label, { color: foreground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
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
  label: {
    ...Fonts.semiBold,
  },
});
