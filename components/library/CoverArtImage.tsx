import { useState, type ReactNode } from "react";
import { PixelRatio, StyleSheet, View } from "react-native";
import { Image, type ImageContentPosition, type ImageStyle } from "expo-image";
import { AppIcon } from "@/components/ui/AppIcon";
import { useCoversNear } from "@/components/ui/LazyCovers";
import { Skeleton } from "@/components/ui/Skeleton";
import { useCoverArtUrl } from "@/hooks/library/use-cover-art-url";
import {
  artistImageSource,
  imageSource,
  serverImageSource,
  type ServerImageSource,
} from "@/lib/api/client";
import type { AlbumCoverHints } from "@/lib/api/library";
import { isValidMbid } from "@/lib/blocklist";
import type { CoverArtType } from "@/lib/types/library";
import { anySizeImageUrls, sizedImageUrl } from "@/lib/image-sizes";
import { useIsOffline } from "@/lib/offline/network";
import { fullSizeCoverUrl } from "@/lib/url";
import { useColors } from "@/hooks/use-colors";

type CoverArtImageProps = {
  type: CoverArtType;
  mbid: string;
  size: number | "fill";
  style?: ImageStyle;
  /** Defaults to a circle for artists and to 8 for everything else. */
  borderRadius?: number;
  /** Which part shows when the image is cropped. Defaults to its center. */
  contentPosition?: ImageContentPosition;
  onLoad?: () => void;
  /**
   * A server artwork path, such as an album's `coverUrl`, or a photo from the
   * metadata. Loaded first, and an archive thumbnail that fails gets its
   * full-size original tried. When neither loads, an artist's photo comes
   * from Aurral's artist image route, and anything else from the MBID lookup.
   */
  coverUrl?: string | null;
  /**
   * The artist is in the Library, so Aurral's own copy of the photo comes
   * before a `coverUrl` from elsewhere, as on the web.
   */
  inLibrary?: boolean;
  /**
   * The `coverUrl` is still on its way. Shows the loading placeholder and
   * holds off the MBID lookup, which can find another picture.
   */
  coverPending?: boolean;
  hints?: AlbumCoverHints;
  /** Drawn in place of the placeholder when no image loads. */
  fallback?: ReactNode;
};

export function CoverArtImage({
  type,
  mbid,
  size,
  style,
  borderRadius: borderRadiusProp,
  contentPosition,
  onLoad,
  coverUrl,
  inLibrary,
  coverPending,
  hints,
  fallback,
}: CoverArtImageProps) {
  // React Native caps a radius at half the side, so a "fill" image is round
  // too.
  const borderRadius =
    borderRadiusProp ?? (type === "artist" ? CIRCLE_RADIUS : 8);
  const near = useCoversNear();
  // Kept per record, because list cells are recycled for other records.
  const recordKey = `${type}:${coverUrl ?? ""}:${mbid}`;
  const [failures, setFailures] = useState({ recordKey, uris: [] as string[] });
  const failedUris = failures.recordKey === recordKey ? failures.uris : [];

  const pixels = pixelsFor(size);
  const isOffline = useIsOffline();
  const given = copiesOf(coverUrl, pixels, isOffline).flatMap(
    (copy) => serverImageSource(copy) ?? [],
  );
  const artistImage =
    type === "artist" && !coverPending && isValidMbid(mbid)
      ? artistImageSource(mbid, pixels)
      : null;
  const ownCopyFirst = inLibrary && !coverUrl?.startsWith("/");
  const listed =
    (artistImage
      ? ownCopyFirst
        ? [artistImage, ...given]
        : [...given, artistImage]
      : given
    ).find(({ uri }) => !failedUris.includes(uri)) ?? null;
  // Only where the artist image route can't be used, since the route answers
  // with the photo the lookup would find.
  const mbidLookup = useCoverArtUrl({
    type,
    mbid: !near || listed || coverPending || artistImage ? undefined : mbid,
    hints,
  });
  const source =
    listed ??
    copiesOf(mbidLookup.url, pixels, isOffline)
      .map(imageSource)
      .find(({ uri }) => !failedUris.includes(uri)) ??
    null;
  const isLoading = !listed && (coverPending || mbidLookup.isLoading);

  const colors = useColors();
  const recyclingKey = source?.uri ?? `${type}-${mbid}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loaded = loadedKey === recyclingKey;

  const sizeStyle =
    size === "fill"
      ? { width: "100%" as const, aspectRatio: 1 }
      : { width: size, height: size };

  if (!near) {
    return (
      <View
        style={[
          sizeStyle,
          { borderRadius, backgroundColor: colors.card },
          style,
        ]}
      />
    );
  }

  if (!isLoading && !source) {
    if (fallback) return fallback;
    return (
      <View
        style={[
          styles.placeholder,
          sizeStyle,
          { borderRadius, backgroundColor: colors.card },
          style,
        ]}
      >
        <AppIcon
          name="song"
          size={size === "fill" ? 48 : size * 0.35}
          color={colors.brand}
        />
      </View>
    );
  }

  return (
    <View style={[sizeStyle, { borderRadius, overflow: "hidden" }, style]}>
      {!loaded && (
        <Skeleton
          width="100%"
          height={0}
          borderRadius={borderRadius}
          style={StyleSheet.absoluteFill}
        />
      )}
      {source && (
        <Image
          source={source}
          placeholder={gridCopyOf(source)}
          placeholderContentFit="cover"
          style={[StyleSheet.absoluteFill, { borderRadius }]}
          contentFit="cover"
          contentPosition={contentPosition}
          transition={200}
          recyclingKey={recyclingKey}
          onLoad={() => {
            setLoadedKey(recyclingKey);
            onLoad?.();
          }}
          onError={() =>
            setFailures({ recordKey, uris: [...failedUris, source.uri] })
          }
        />
      )}
    </View>
  );
}

/**
 * What a cell that fills its column loads. A page's cover is bigger, so it
 * shows this copy, on the phone since the grid, until its own arrives.
 */
const GRID_PIXELS = 512;

/** Null when the image has no smaller copy, or is one. */
function gridCopyOf(source: ServerImageSource): ServerImageSource | null {
  const uri = sizedImageUrl(source.uri, GRID_PIXELS);
  return uri === source.uri ? null : { ...source, uri };
}

/** The image's width on screen in pixels. */
function pixelsFor(size: number | "fill"): number {
  return size === "fill" ? GRID_PIXELS : size * PixelRatio.get();
}

/**
 * The copy to load, then the full-size original of an archive thumbnail. With
 * no connection, every other copy the phone may still hold.
 */
function copiesOf(
  url: string | null | undefined,
  pixels: number,
  isOffline: boolean,
): string[] {
  if (!url) return [];
  if (isOffline) return anySizeImageUrls(url, pixels);
  const sized = sizedImageUrl(url, pixels);
  const original = fullSizeCoverUrl(url);
  return original === url ? [sized] : [sized, original];
}

const CIRCLE_RADIUS = 9999;

const styles = StyleSheet.create({
  placeholder: {
    justifyContent: "center",
    alignItems: "center",
  },
});
