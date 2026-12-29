import { SymbolView } from "expo-symbols";
import type { ColorValue, StyleProp, ViewProps, ViewStyle } from "react-native";
import { ICONS, type IconKey, type IconSpec } from "@/constants/icons";

type AppIconProps = {
  name: IconKey;
  size?: number;
  color?: ColorValue;
  style?: StyleProp<ViewStyle>;
} & Pick<
  ViewProps,
  | "testID"
  | "accessibilityLabel"
  | "accessibilityElementsHidden"
  | "importantForAccessibility"
>;

/**
 * iOS-only AppIcon: omits the Android Material Symbols font import so Metro
 * leaves that font out of the iOS bundle.
 */
export function AppIcon({
  name,
  size = 24,
  color,
  style,
  testID,
  accessibilityLabel,
  ...accessibility
}: AppIconProps) {
  const icon: IconSpec = ICONS[name];
  return (
    <SymbolView
      name={icon.ios}
      weight={icon.filled ? "regular" : undefined}
      size={size}
      tintColor={color}
      style={style}
      testID={testID ?? `icon-${name}`}
      accessible={accessibilityLabel ? true : undefined}
      accessibilityRole={accessibilityLabel ? "image" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={
        accessibilityLabel ? undefined : "no-hide-descendants"
      }
      {...accessibility}
    />
  );
}
