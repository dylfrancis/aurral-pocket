import { Host } from "@expo/ui/jetpack-compose";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import type { ThemedHostProps } from "./themed-host";

/**
 * Holds Compose content in the theme's colors. Left alone, Compose takes its
 * menus, rows and text from the phone's wallpaper.
 */
export function ThemedHost({
  ignoreSafeArea: _ignoreSafeArea,
  ...props
}: ThemedHostProps) {
  const colors = useColors();
  return (
    <Host
      colorScheme={useColorScheme()}
      colorOverrides={{
        primary: colors.brand,
        onPrimary: colors.buttonPrimaryText,
        background: colors.background,
        onBackground: colors.text,
        surface: colors.background,
        onSurface: colors.text,
        surfaceVariant: colors.surfaceMid,
        onSurfaceVariant: colors.subtle,
        surfaceContainerLow: colors.card,
        // Settings rows and menus.
        surfaceContainer: colors.card,
        surfaceContainerHigh: colors.surfaceMid,
        surfaceContainerHighest: colors.surfaceMid,
        secondaryContainer: colors.surfaceMid,
        onSecondaryContainer: colors.text,
        outline: colors.tertiary,
        outlineVariant: colors.separator,
        error: colors.error,
      }}
      {...props}
    />
  );
}
