import { useEffect } from "react";
import { Image } from "expo-image";
import {
  coverSources,
  useCoverColorQuery,
} from "@/hooks/player/use-cover-color";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import { NO_COVER_COLORS, tintForScheme } from "@/lib/player/artwork-tint";
import { useCurrentTrack, useNextTrack } from "@/lib/player/player";
import {
  setPlayingCover,
  usePlayingGlow,
  useThemeSettings,
} from "@/lib/theme/store";

/**
 * Reads the playing song's cover for the player's glow and Immersive mode. The
 * last song's colors stay until the next cover is read, so nothing flashes
 * back to the theme's own between two songs.
 *
 * The next song's cover and colors are read ahead, once this one's are in, so
 * neither waits for the server as the song changes.
 */
export function useFollowPlayingCover(): void {
  const { data, isLoading } = useCoverColorQuery(useCurrentTrack());

  useEffect(() => {
    if (!isLoading) setPlayingCover(data ?? NO_COVER_COLORS);
  }, [data, isLoading]);
  useEffect(() => () => setPlayingCover(NO_COVER_COLORS), []);

  const next = useNextTrack();
  const upcoming = isLoading ? null : next;
  useCoverColorQuery(upcoming);
  useEffect(() => {
    const [cover] = coverSources(upcoming);
    if (!cover) return;
    void Image.prefetch(cover.uri, { headers: cover.headers }).catch(() => {});
  }, [upcoming]);
}

/**
 * The glow behind the playing song's cover. In Immersive mode it changes in
 * the same step as the app's colors, so it mustn't ease in on its own.
 */
export function usePlayingTint(): { tint: string; fadesWithApp: boolean } {
  const scheme = useColorScheme();
  const { background } = useColors();
  const glow = usePlayingGlow();
  const { matchArtwork } = useThemeSettings().document;
  return {
    tint: glow ? tintForScheme(glow, scheme) : background,
    fadesWithApp: matchArtwork,
  };
}
