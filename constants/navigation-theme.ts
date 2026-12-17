import {
  DarkTheme,
  DefaultTheme,
  type Theme,
} from "expo-router/react-navigation";
import type { Palette } from "@/lib/theme/palette";
import type { ThemeMode } from "@/lib/types/theme";

/** The navigators' colors, from the app's palette. */
export function navigationTheme(colors: Palette, mode: ThemeMode): Theme {
  const dark = mode === "dark";
  return {
    dark,
    colors: {
      primary: colors.brand,
      background: colors.background,
      card: colors.card,
      text: colors.text,
      border: colors.separator,
      notification: colors.error,
    },
    fonts: (dark ? DarkTheme : DefaultTheme).fonts,
  };
}
