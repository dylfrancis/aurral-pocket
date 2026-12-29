import { useState } from "react";
import { AppIcon } from "@/components/ui/AppIcon";
import { Image } from "expo-image";
import { PixelRatio, StyleSheet, View } from "react-native";
import { imageSource, serverImageSource } from "@/lib/api/client";
import { anySizeImageUrls, sizedImageUrl } from "@/lib/image-sizes";
import { useIsOffline } from "@/lib/offline/network";
import { useColors } from "@/hooks/use-colors";

type PlayerArtworkProps = {
  url: string | null;
  /** The cover on the server. Loaded instead of `url`, which is its fallback. */
  coverPath?: string | null;
  size: number | "fill";
  borderRadius?: number;
  onLoad?: () => void;
};

/**
 * Artwork for a queued track. Queue items carry the image already resolved, so
 * this skips the cover-art lookup that CoverArtImage does for library entities.
 */
export function PlayerArtwork({
  url,
  coverPath,
  size,
  borderRadius = 8,
  onLoad,
}: PlayerArtworkProps) {
  const [failedUris, setFailedUris] = useState<string[]>([]);
  const pixels = size === "fill" ? Infinity : size * PixelRatio.get();
  const isOffline = useIsOffline();
  const copiesOf = (image: string | null | undefined) =>
    !image
      ? []
      : isOffline
        ? anySizeImageUrls(image, pixels)
        : [...new Set([sizedImageUrl(image, pixels), image])];
  const serverSource = copiesOf(coverPath)
    .map((copy) => serverImageSource(copy))
    .find((copy) => copy && !failedUris.includes(copy.uri));
  const urls = copiesOf(url);
  // The last one shows even once it has failed: nothing comes after it.
  const urlToLoad = urls.find((copy) => !failedUris.includes(copy)) ?? urls[0];
  const source = serverSource ?? (urlToLoad ? imageSource(urlToLoad) : null);
  const colors = useColors();
  const sizeStyle =
    size === "fill"
      ? { width: "100%" as const, aspectRatio: 1 }
      : { width: size, height: size };

  if (!source) {
    return (
      <View
        style={[
          styles.placeholder,
          sizeStyle,
          { borderRadius, backgroundColor: colors.card },
        ]}
      >
        <AppIcon
          name="song"
          size={size === "fill" ? 48 : size * 0.5}
          color={colors.brand}
        />
      </View>
    );
  }

  return (
    <Image
      source={source}
      style={[sizeStyle, { borderRadius }]}
      contentFit="cover"
      transition={150}
      onLoad={onLoad}
      onError={() => setFailedUris((failed) => [...failed, source.uri])}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
