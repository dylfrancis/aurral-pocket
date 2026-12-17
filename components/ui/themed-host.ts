import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

export type ThemedHostProps = {
  matchContents?: boolean | { vertical?: boolean; horizontal?: boolean };
  /**
   * iOS only. In scroll content, a host that keeps the bars' safe area draws
   * its content below them as it passes underneath.
   */
  ignoreSafeArea?: "all" | "keyboard";
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};
