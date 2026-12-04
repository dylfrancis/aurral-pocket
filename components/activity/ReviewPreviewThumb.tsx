import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { useColors } from "@/hooks/use-colors";
import { useCoverArtUrl } from "@/hooks/library/use-cover-art-url";
import {
  toggleReviewPreview,
  useReviewPreviewProgress,
  useReviewPreviewStatus,
  type ReviewPreview,
} from "@/lib/player/review-preview";

const BADGE_COLOR = "rgba(0, 0, 0, 0.55)";
const BADGE_ICON_COLOR = "#fff";

type ReviewPreviewThumbProps = {
  preview: Omit<ReviewPreview, "artwork">;
  /** The artist whose photo the player shows. */
  artistMbid: string | null;
  children: ReactNode;
};

/**
 * A review row's artwork, which plays the download it holds. The row's own
 * press stays with the rest of the row.
 */
export function ReviewPreviewThumb({
  preview,
  artistMbid,
  children,
}: ReviewPreviewThumbProps) {
  const status = useReviewPreviewStatus(preview.jobId);
  // The row's photo is already loading, so this asks for nothing more.
  const { url: artwork } = useCoverArtUrl({
    type: "artist",
    mbid: artistMbid ?? undefined,
  });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        status === "playing"
          ? "Pause preview"
          : status === "loading"
            ? "Stop preview"
            : "Play preview"
      }
      onPress={() => toggleReviewPreview({ ...preview, artwork }, status)}
      style={styles.thumb}
    >
      {children}
      <View style={styles.center} pointerEvents="none">
        <View style={styles.badge}>
          {status === "loading" ? (
            <ActivityIndicator size="small" color={BADGE_ICON_COLOR} />
          ) : (
            <AppIcon
              name={status === "playing" ? "pause" : "play"}
              size={16}
              color={BADGE_ICON_COLOR}
            />
          )}
        </View>
      </View>
      {status === "idle" ? null : <PreviewProgress />}
    </Pressable>
  );
}

/** Its own component, so a progress tick repaints only the line. */
function PreviewProgress() {
  const colors = useColors();
  const progress = useReviewPreviewProgress();
  return (
    <View
      style={[styles.track, { backgroundColor: colors.separator }]}
      pointerEvents="none"
    >
      <View
        style={[
          styles.fill,
          { width: `${progress * 100}%`, backgroundColor: colors.brand },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: {
    width: 56,
    height: 56,
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BADGE_COLOR,
  },
  track: {
    position: "absolute",
    left: 6,
    right: 6,
    bottom: -7,
    height: 3,
    borderRadius: 1.5,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
  },
});
