import { useQuery } from "@tanstack/react-query";
import { getColors } from "react-native-image-colors";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import { imageSource, serverImageSource } from "@/lib/api/client";
import {
  NO_COVER_COLORS,
  pickCoverAccent,
  pickCoverColor,
  tintForScheme,
  type CoverColors,
} from "@/lib/player/artwork-tint";
import { playerKeys } from "@/lib/query-keys";

type ImageSource = { uri: string; headers?: Record<string, string> };

/** Where a cover loads from: the server's path first, then the URL. */
export type CoverSources = {
  coverPath?: string | null;
  artwork?: string | null;
};

/** In the order the artwork loads in: the server's cover, then the URL. */
export function coverSources(cover: CoverSources | null): ImageSource[] {
  return [
    serverImageSource(cover?.coverPath),
    cover?.artwork ? imageSource(cover.artwork) : null,
  ].filter((source): source is ImageSource => source !== null);
}

export function useCoverColorQuery(cover: CoverSources | null) {
  const sources = coverSources(cover);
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
 * A page's own cover's color, shifted so the scheme's text reads on it. The
 * background stands in while the cover loads, or when there is none.
 */
export function useCoverTint(cover: CoverSources | null): string {
  const scheme = useColorScheme();
  const { background } = useColors();
  const color = useCoverColorQuery(cover).data?.color;
  return color ? tintForScheme(color, scheme) : background;
}

async function loadCoverColors(sources: ImageSource[]): Promise<CoverColors> {
  for (const source of sources) {
    try {
      const colors = await getColors(source.uri, {
        headers: source.headers,
        quality: "low",
      });
      return {
        color: pickCoverColor(colors),
        accent: pickCoverAccent(colors),
      };
    } catch {
      // Try the next source.
    }
  }
  return NO_COVER_COLORS;
}
