import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

export type ThemedHostProps = {
  /** For a control among React Native views. Without it the host fills its space. */
  matchContents?: boolean | { vertical?: boolean; horizontal?: boolean };
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};
