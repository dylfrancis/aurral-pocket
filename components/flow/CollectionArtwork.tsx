import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { FlowArtwork } from "./FlowArtwork";
import { useAuth } from "@/contexts/auth-context";
import { getFlowArtworkSource } from "@/lib/api/flow";
import type { PlaylistStats } from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";

type Props = {
  collection: {
    id: string;
    name: string;
    artworkRevision?: number;
    trackCount?: number;
  };
  kind: "flow" | "playlist";
  stats?: PlaylistStats;
  /** "fill" is a square as wide as its parent. */
  size: number | "fill";
  radius: number;
};

export function CollectionArtwork({
  collection,
  kind,
  stats,
  size,
  radius,
}: Props) {
  const colors = useColors();
  const { token } = useAuth();
  const artworkSource = getFlowArtworkSource(
    collection.id,
    token,
    collection.artworkRevision,
  );
  // Kept per URL: new artwork arrives under a new revision, so a new URL,
  // which starts unloaded and unfailed.
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const imageLoaded = loadedUri === artworkSource.uri;
  const imageFailed = failedUri === artworkSource.uri;

  // Retry a failed load when new stats arrive — the backend writes
  // the artwork when a flow first runs, so a stats change is a good signal
  // that the previously-404'd URL is now valid.
  const statsKey = stats
    ? `${stats.done}-${stats.total}`
    : `count-${collection.trackCount ?? 0}`;
  const [prevStatsKey, setPrevStatsKey] = useState(statsKey);
  if (prevStatsKey !== statsKey) {
    setPrevStatsKey(statsKey);
    setFailedUri(null);
  }

  return (
    <View
      style={[
        styles.frame,
        size === "fill" ? styles.fill : { width: size, height: size },
        { borderRadius: radius, borderColor: colors.separator },
      ]}
    >
      <FlowArtwork
        name={collection.name}
        kind={kind}
        size={size}
        radius={radius}
      />
      {!imageFailed ? (
        <Image
          source={artworkSource}
          style={[StyleSheet.absoluteFill, { opacity: imageLoaded ? 1 : 0 }]}
          contentFit="cover"
          transition={150}
          cachePolicy="memory-disk"
          onLoad={() => setLoadedUri(artworkSource.uri)}
          onError={() => setFailedUri(artworkSource.uri)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  fill: {
    width: "100%",
    aspectRatio: 1,
  },
});
