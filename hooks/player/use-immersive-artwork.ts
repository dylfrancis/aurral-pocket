import { useEffect } from "react";
import { useCoverColorQuery } from "@/hooks/player/use-cover-color";
import { coverAccent } from "@/lib/player/artwork-tint";
import { useCurrentTrack } from "@/lib/player/player";
import { setArtworkColor, useThemeSettings } from "@/lib/theme/store";

/**
 * Immersive mode: hands the playing song's color to the theme. The last song's
 * stays until the next cover is read, so the app doesn't flash back to the
 * theme's own accent between two songs.
 */
export function useImmersiveArtwork(): void {
  const track = useCurrentTrack();
  const { matchArtwork } = useThemeSettings().document;
  const { data, isLoading } = useCoverColorQuery(matchArtwork ? track : null);

  useEffect(() => {
    if (!isLoading) setArtworkColor(coverAccent(data ?? null));
  }, [data, isLoading]);
  useEffect(() => () => setArtworkColor(null), []);
}
