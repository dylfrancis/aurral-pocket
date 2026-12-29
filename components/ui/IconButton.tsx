import {
  type ColorValue,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import { MIN_TAP_SIZE, Radius } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

const CIRCLE_ICON_RATIO = 0.48;

type IconButtonProps = Omit<
  PressableProps,
  "style" | "children" | "accessibilityLabel"
> & {
  icon: IconKey;
  /** What it does, for screen readers: there are no words to read. */
  accessibilityLabel: string;
  /** `tinted` and `filled` are circles: quiet, and in the accent. */
  variant?: "plain" | "tinted" | "filled";
  /** The room it takes each way. Its tap area is never under 44. */
  size: number;
  /** All of `size` when plain, and about half of a circle. */
  iconSize?: number;
  color?: ColorValue;
  style?: StyleProp<ViewStyle>;
};

/** Every button that's only an icon. One with words is a `Button`. */
export function IconButton({
  icon,
  variant = "plain",
  size,
  iconSize = variant === "plain" ? size : Math.round(size * CIRCLE_ICON_RATIO),
  color,
  disabled,
  style,
  ...rest
}: IconButtonProps) {
  const colors = useColors();
  const backgroundColor = {
    plain: undefined,
    // See-through, so it shows on a sheet as well as on a page.
    tinted: colors.tagFill,
    filled: colors.buttonPrimary,
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={Math.max(0, (MIN_TAP_SIZE - size) / 2)}
      style={({ pressed }) => [
        styles.button,
        { width: size, height: size, backgroundColor },
        disabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
      {...rest}
    >
      <AppIcon
        name={icon}
        size={iconSize}
        color={
          color ??
          (variant === "filled" ? colors.buttonPrimaryText : colors.text)
        }
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radius.round,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.6,
  },
});
