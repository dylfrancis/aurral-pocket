import { useMemo } from "react";
import { DefaultTheme, type Theme } from "expo-router/react-navigation";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";

/**
 * The navigators' colors. They all redraw with this, hidden tabs' too, so it
 * leaves out the accent, the one color most songs change in Immersive mode.
 * Nothing draws in `primary`: every header sets a tint of its own.
 */
export function useNavigationTheme(): Theme {
  const dark = useColorScheme() === "dark";
  const { background, card, text, separator, error } = useColors();
  return useMemo(
    () => ({
      dark,
      colors: {
        primary: text,
        background,
        card,
        text,
        border: separator,
        notification: error,
      },
      fonts: DefaultTheme.fonts,
    }),
    [dark, background, card, text, separator, error],
  );
}
