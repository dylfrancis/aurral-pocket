import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { useColors } from "@/hooks/use-colors";
import {
  toggleReviewPreview,
  useReviewPreviewProgress,
  useReviewPreviewStatus,
} from "@/lib/player/review-preview";

const BADGE_COLOR = "rgba(0, 0, 0, 0.55)";
const BADGE_ICON_COLOR = "#fff";

type ReviewPreviewThumbProps = {
  jobId: string;
  /** The staged file's name, which hints at its format. */
  filename: string | null;
  children: ReactNode;
};

/**
 * A review row's artwork, which plays the download it holds. The row's own
 * press stays with the rest of the row.
 */
export function ReviewPreviewThumb({
  jobId,
  filename,
  children,
}: ReviewPreviewThumbProps) {
  const status = useReviewPreviewStatus(jobId);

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
      onPress={() => toggleReviewPreview(jobId, filename)}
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
      {status === "idle" ? null : <PreviewProgress jobId={jobId} />}
    </Pressable>
  );
}

/** Its own component, so a progress tick repaints only the line. */
function PreviewProgress({ jobId }: { jobId: string }) {
  const colors = useColors();
  const progress = useReviewPreviewProgress(jobId);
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
