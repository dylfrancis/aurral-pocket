import {
  DarkTheme,
  DefaultTheme,
  type Theme,
} from "expo-router/react-navigation";
import { Colors } from "@/constants/theme";

/** The navigators' colors for each appearance, from the app's palette. */
export const NAVIGATION_THEMES: Record<"light" | "dark", Theme> = {
  dark: {
    dark: true,
    colors: {
      primary: Colors.dark.brand,
      background: Colors.dark.background,
      card: Colors.dark.card,
      text: Colors.dark.text,
      border: Colors.dark.separator,
      notification: Colors.dark.error,
    },
    fonts: DarkTheme.fonts,
  },
  light: {
    dark: false,
    colors: {
      primary: Colors.light.brand,
      background: Colors.light.background,
      card: Colors.light.card,
      text: Colors.light.text,
      border: Colors.light.separator,
      notification: Colors.light.error,
    },
    fonts: DefaultTheme.fonts,
  },
};
