import { useColorScheme } from "@/hooks/use-color-scheme";
import { usePalette } from "@/lib/theme/store";

/** The theme's colors for the current color scheme. */
export function useColors() {
  return usePalette(useColorScheme());
}
