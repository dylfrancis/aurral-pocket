import { useState } from "react";
import { AppIcon } from "@/components/ui/AppIcon";
import { Image } from "expo-image";
import { PixelRatio, StyleSheet, View } from "react-native";
import { imageSource, serverImageSource } from "@/lib/api/client";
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
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const pixels = size === "fill" ? 512 : size * PixelRatio.get();
  const serverSource = serverImageSource(coverPath, pixels);
  const source =
    serverSource && serverSource.uri !== failedUri
      ? serverSource
      : url
        ? imageSource(url, pixels)
        : null;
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
      recyclingKey={source.uri}
      onLoad={onLoad}
      onError={() => {
        if (source === serverSource) setFailedUri(serverSource.uri);
      }}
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
