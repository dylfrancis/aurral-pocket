import { StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { useColors } from "@/hooks/use-colors";
import { reviewReason } from "@/lib/activity-review";
import type { ActivityItem } from "@/lib/types/activity";
import { ActivityThumb } from "./ActivityThumb";
import { ReviewActions } from "./ReviewActions";

type ActivityAlbumTracksProps = {
  tracks: ActivityItem[];
  /**
   * Lists a song awaiting review with its file and decisions. Without it, the
   * song is a row like the rest.
   */
  review?: { canPreview: boolean };
};

export function ActivityAlbumTracks({
  tracks,
  review,
}: ActivityAlbumTracksProps) {
  const multiDisc = tracks.some((track) => (track.discNumber ?? 1) > 1);

  return (
    <View>
      {tracks.map((track) => {
        if (review && track.status === "blocked") {
          return (
            <ReviewTrack
              key={track.id}
              track={track}
              canPreview={review.canPreview}
            />
          );
        }
        const number = track.trackNumber ?? "";
        return (
          <AlbumTrack
            key={track.id}
            track={track}
            number={
              multiDisc && number
                ? `${track.discNumber ?? 1}-${number}`
                : number
            }
          />
        );
      })}
    </View>
  );
}

function ReviewTrack({
  track,
  canPreview,
}: {
  track: ActivityItem;
  canPreview: boolean;
}) {
  const colors = useColors();
  const reason = reviewReason(track);
  return (
    <View style={styles.reviewTrack}>
      <ActivityThumb item={track} canPreview={canPreview} />
      <View style={styles.meta}>
        <Text variant="body" numberOfLines={1}>
          {track.trackName || track.title}
        </Text>
        {reason ? (
          <Text variant="caption" style={{ color: colors.text }}>
            {reason}
          </Text>
        ) : null}
        {track.sourceFilename ? (
          <Text
            variant="caption"
            numberOfLines={1}
            style={{ color: colors.subtle }}
          >
            {track.sourceFilename}
          </Text>
        ) : null}
        {track.jobId && track.canReview ? (
          <ReviewActions jobId={track.jobId} />
        ) : null}
      </View>
    </View>
  );
}

function AlbumTrack({
  track,
  number,
}: {
  track: ActivityItem;
  number: string | number;
}) {
  const colors = useColors();
  const title = track.trackName || track.title;
  const ready = track.status === "completed" || track.status === "available";
  return (
    <View
      style={styles.track}
      accessible
      accessibilityLabel={[title, track.statusLabel].filter(Boolean).join(", ")}
    >
      <Text variant="caption" style={[styles.number, { color: colors.subtle }]}>
        {number}
      </Text>
      <Text variant="body" numberOfLines={1} style={styles.title}>
        {title}
      </Text>
      {ready ? (
        <AppIcon name="check" size={16} color={colors.brand} />
      ) : (
        <Text
          variant="caption"
          style={{
            color: track.status === "failed" ? colors.error : colors.subtle,
          }}
        >
          {track.statusLabel}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  // As wide as the artwork, so every title lines up with the album's.
  number: {
    width: 56,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  title: {
    flex: 1,
    // A sheet measures its rows before it has a width, and with flex alone
    // the text keeps that first, full width and runs past the row's end.
    flexShrink: 1,
  },
  reviewTrack: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 10,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
});
