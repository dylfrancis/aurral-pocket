import { useQuery } from "@tanstack/react-query";
import { getColors } from "react-native-image-colors";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import {
  imageSource,
  serverImageSource,
  type ServerImageSource,
} from "@/lib/api/client";
import type { HexColor } from "@/lib/color";
import { sizedImageUrl } from "@/lib/image-sizes";
import {
  NO_COVER_COLORS,
  pickCoverColors,
  tintForScheme,
  type CoverColors,
} from "@/lib/player/artwork-tint";
import { playerKeys } from "@/lib/query-keys";

/** Where a cover loads from: the server's path first, then the URL. */
export type CoverSources = {
  coverPath?: string | null;
  artwork?: string | null;
};

/** In the order the artwork loads in: the server's cover, then the URL. */
export function coverSources(
  cover: CoverSources | null,
  pixels = Infinity,
): ServerImageSource[] {
  return [
    serverImageSource(cover?.coverPath, pixels),
    cover?.artwork ? imageSource(sizedImageUrl(cover.artwork, pixels)) : null,
  ].filter((source): source is ServerImageSource => source !== null);
}

/** Reading a cover's colors samples it down, so the smallest copy will do. */
const COLOR_PIXELS = 128;

export function useCoverColorQuery(cover: CoverSources | null) {
  const sources = coverSources(cover, COLOR_PIXELS);
  const key = sources[0]?.uri ?? null;

  return useQuery({
    queryKey: playerKeys.coverColor(key ?? ""),
    queryFn: () => loadCoverColors(sources),
    enabled: key !== null,
    // A cover's colors never change.
    staleTime: Infinity,
    retry: false,
  });
}

/**
 * A cover's color, shifted so the scheme's text reads on it. The background
 * stands in while the cover loads, or when there is none.
 */
export function useSchemeTint(color: HexColor | null | undefined): HexColor {
  const scheme = useColorScheme();
  const { background } = useColors();
  return color ? tintForScheme(color, scheme) : background;
}

/** The tint of a page's own cover. */
export function useCoverTint(cover: CoverSources | null): HexColor {
  return useSchemeTint(useCoverColorQuery(cover).data?.color);
}

async function loadCoverColors(
  sources: ServerImageSource[],
): Promise<CoverColors> {
  for (const source of sources) {
    try {
      return pickCoverColors(
        await getColors(source.uri, {
          headers: source.headers,
          quality: "low",
        }),
      );
    } catch {
      // Try the next source.
    }
  }
  return NO_COVER_COLORS;
}
