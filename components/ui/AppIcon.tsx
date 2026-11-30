import { MaterialSymbols_400Regular_Filled } from "@expo-google-fonts/material-symbols/400Regular_Filled";
import { SymbolView } from "expo-symbols";
import type { ColorValue, StyleProp, ViewProps, ViewStyle } from "react-native";
import { ICONS, type IconKey, type IconSpec } from "@/constants/icons";

const FILLED = {
  ios: "regular",
  android: {
    name: "MaterialSymbols_400Regular_Filled",
    font: MaterialSymbols_400Regular_Filled,
  },
} as const;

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

/** An icon from the app's set: an SF Symbol on iOS, a Material Symbol on Android. */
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
      name={{ ios: icon.ios, android: icon.android }}
      weight={icon.filled ? FILLED : undefined}
      size={size}
      tintColor={color}
      style={style}
      testID={testID ?? `icon-${name}`}
      // A labelled icon carries meaning of its own, so it's read out. Any other
      // stays out of its row's name: Android draws the glyph as text.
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
