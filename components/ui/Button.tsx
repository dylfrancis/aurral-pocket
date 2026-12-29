import {
  ActivityIndicator,
  type ColorValue,
  type GestureResponderEvent,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  type TextProps,
  type ViewStyle,
} from "react-native";
import * as Haptics from "expo-haptics";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { Fonts, MIN_TAP_SIZE, Radius } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

type ButtonVariant = "primary" | "secondary" | "outline" | "inline";
type ButtonSize = "small" | "medium" | "large";

interface ButtonProps
  extends
    Omit<PressableProps, "style" | "children">,
    Pick<TextProps, "maxFontSizeMultiplier"> {
  title: string;
  icon?: IconKey;
  /** Takes no press. The spinner stands in for the icon, or for the title. */
  loading?: boolean;
  /** `inline` is a text link. */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /**
   * Takes the row's width, shared evenly with any others that fill it. A
   * `large` button does, and the rest are as wide as their title.
   */
  fill?: boolean;
  /** The title's and icon's color, in place of the variant's. */
  color?: ColorValue;
  /** Off for a press that plays its own. */
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Every button with words. One that's only an icon is an `IconButton`. */
export function Button({
  title,
  icon,
  loading = false,
  disabled,
  variant = "primary",
  size = variant === "inline" ? "medium" : "large",
  fill = size === "large",
  color,
  haptic = variant === "primary",
  maxFontSizeMultiplier,
  style,
  onPress,
  ...rest
}: ButtonProps) {
  const colors = useColors();
  const isDisabled = !!disabled || loading;
  const inline = variant === "inline";
  const { minHeight, iconSize, text } = SIZES[size];
  const height = inline ? text.lineHeight + INLINE_PADDING * 2 : minHeight;
  const slop = Math.max(0, (MIN_TAP_SIZE - height) / 2);

  const look: Record<ButtonVariant, { foreground: string; box: ViewStyle }> = {
    primary: {
      foreground: colors.buttonPrimaryText,
      box: { backgroundColor: colors.buttonPrimary },
    },
    // See-through, so it shows on a sheet as well as on a page.
    secondary: {
      foreground: colors.text,
      box: { backgroundColor: colors.tagFill },
    },
    outline: {
      foreground: colors.text,
      box: {
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.separator,
      },
    },
    inline: { foreground: colors.brand, box: styles.inline },
  };
  const foreground = color ?? look[variant].foreground;

  const handlePress = (event: GestureResponderEvent) => {
    if (haptic) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onPress?.(event);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={loading ? title : undefined}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      hitSlop={{ top: slop, bottom: slop }}
      style={({ pressed }) => [
        styles.button,
        !inline && [styles.filled, styles[size]],
        look[variant].box,
        fill && styles.fill,
        isDisabled && !loading && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
      disabled={isDisabled}
      onPress={handlePress}
      {...rest}
    >
      {loading ? (
        // The icon's width and the title's height, so nothing moves.
        <ActivityIndicator
          testID="button-loading-indicator"
          size={iconSize}
          color={foreground}
          style={{ height: text.lineHeight }}
        />
      ) : icon ? (
        <AppIcon name={icon} size={iconSize} color={foreground} />
      ) : null}
      {loading && !icon ? null : (
        <Text
          maxFontSizeMultiplier={maxFontSizeMultiplier}
          style={[
            styles.title,
            text,
            inline ? Fonts.medium : Fonts.semiBold,
            { color: foreground },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const INLINE_PADDING = 8;

const SIZES = {
  small: {
    minHeight: 32,
    iconSize: 16,
    text: { fontSize: 13, lineHeight: 18 },
  },
  medium: {
    minHeight: 44,
    iconSize: 18,
    text: { fontSize: 15, lineHeight: 21 },
  },
  large: {
    minHeight: 50,
    iconSize: 18,
    text: { fontSize: 17, lineHeight: 22 },
  },
} satisfies Record<ButtonSize, object>;

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  filled: {
    borderRadius: Radius.round,
  },
  // Not `flex: 1`, which keeps the uneven widths a sheet's rows are first
  // measured at, before the sheet has a width.
  fill: {
    width: "100%",
    flexShrink: 1,
  },
  // Least heights, so larger text grows the button.
  small: {
    minHeight: SIZES.small.minHeight,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  medium: {
    minHeight: SIZES.medium.minHeight,
    paddingVertical: 8,
    paddingHorizontal: 20,
  },
  large: {
    minHeight: SIZES.large.minHeight,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  inline: {
    justifyContent: "flex-start",
    padding: INLINE_PADDING,
  },
  // Larger text wraps inside its half of a row.
  title: {
    flexShrink: 1,
    textAlign: "center",
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.6,
  },
});
