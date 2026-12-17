import { createContext, use, useMemo, useSyncExternalStore } from "react";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { themePalette, type Palette } from "@/lib/theme/palette";
import { getLook, onThemeChanged, type Look } from "@/lib/theme/store";
import type { ThemeMode } from "@/lib/types/theme";

/**
 * A tab's and a page's own look, which can be behind the app's. Two contexts,
 * as React redraws whatever reads one that changed further up, even from a
 * nearer provider that didn't: one would redraw the pages under the top one.
 */
export const TabLook = createContext<Look | null>(null);
export const PageLook = createContext<Look | null>(null);

const neverChanges = () => () => {};
const getNoLook = () => null;

const palettes = new WeakMap<Look, Partial<Record<ThemeMode, Palette>>>();

function paletteOf(look: Look, mode: ThemeMode): Palette {
  const byMode = palettes.get(look) ?? {};
  palettes.set(look, byMode);
  return (byMode[mode] ??= themePalette(look.theme, mode, look));
}

/** The theme's colors for the current color scheme. */
export function useColors(): Palette {
  const mode = useColorScheme();
  const own = use(PageLook) ?? use(TabLook);
  // React can't pause what a store redraws, so what's in a tab or a page
  // doesn't listen to this one.
  const app = useSyncExternalStore(
    own ? neverChanges : onThemeChanged,
    own ? getNoLook : getLook,
  );
  return paletteOf(own ?? app ?? getLook(), mode);
}

/**
 * The few colors a stack's headers draw in. Most songs change only the accent
 * in Immersive mode, and with no other color in here the stack isn't redrawn.
 */
export function useHeaderColors(): Pick<
  Palette,
  "background" | "text" | "subtle"
> {
  const { background, text, subtle } = useColors();
  return useMemo(
    () => ({ background, text, subtle }),
    [background, text, subtle],
  );
}
