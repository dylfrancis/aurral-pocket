import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import * as Haptics from "expo-haptics";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { Text } from "@/components/ui/Text";
import { ActivityAlbumTracks } from "./ActivityAlbumTracks";
import { ActivityStatusBadge } from "./ActivityStatusBadge";
import { ActivityThumb } from "./ActivityThumb";
import { ReviewActions } from "./ReviewActions";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import { reviewReason } from "@/lib/activity-review";
import { formatDate } from "@/lib/date-time";
import {
  activitySourceLabel,
  activityUpgradeLabel,
} from "@/lib/activity-views";
import { Fonts } from "@/constants/theme";
import type { DownloadStatusEntry } from "@/lib/types/library";
import type { ActivityItem } from "@/lib/types/activity";
import { useColors } from "@/hooks/use-colors";

function secondaryText(item: ActivityItem): string | null {
  // An album download carries its first track's subtitle and filename, so it
  // gets its own.
  if (item.kind === "album_download") {
    const tracks = item.children?.length ?? 0;
    const progress =
      item.status === "completed" && tracks > 0
        ? `${tracks} ${tracks === 1 ? "track" : "tracks"}`
        : item.progressLabel;
    return [item.artistName, progress].filter(Boolean).join(" · ") || null;
  }
  // A held track's subtitle is the reason, which has a line of its own.
  return item.status === "blocked" ? item.sourceFilename : item.subtitle;
}

function reviewJobId(item: ActivityItem): string | null {
  return item.status === "blocked" && item.canReview ? item.jobId : null;
}

type ActivityRowProps = {
  item: ActivityItem;
  downloadEntry?: DownloadStatusEntry;
  hasActions: boolean;
  canPreview: boolean;
  showTracks: boolean;
  onPress?: () => void;
  onLongPress: () => void;
};

export const ActivityRow = React.memo(function ActivityRow({
  item,
  downloadEntry,
  hasActions,
  canPreview,
  showTracks,
  onPress,
  onLongPress,
}: ActivityRowProps) {
  const colors = useColors();
  // This row is memoized, so subscribe here: a changed server format has to
  // repaint the date even when the item props stay the same.
  useDateTimeFormat();

  const requestedLabel = formatDate(new Date(item.requestedAt), {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const reason = reviewReason(item);
  const subtitle = secondaryText(item);
  const jobId = reviewJobId(item);
  const upgradeLabel = activityUpgradeLabel(item);
  const sourceLabel = activitySourceLabel(item);

  const handleLongPress = () => {
    if (!hasActions) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    onLongPress();
  };

  const content = (
    <>
      <ActivityThumb item={item} canPreview={canPreview} />
      <View style={styles.meta}>
        <Text
          variant="body"
          numberOfLines={1}
          style={[styles.title, { color: colors.text }]}
        >
          {item.title}
        </Text>
        {reason ? (
          <Text variant="caption" style={{ color: colors.text }}>
            {reason}
          </Text>
        ) : null}
        {subtitle ? (
          <Text
            variant="caption"
            numberOfLines={1}
            style={{ color: colors.subtle }}
          >
            {subtitle}
          </Text>
        ) : null}
        <View style={styles.statusRow}>
          <ActivityStatusBadge item={item} downloadEntry={downloadEntry} />
          {upgradeLabel ? <Chip label={upgradeLabel} icon="trending" /> : null}
        </View>
        <Text variant="caption" numberOfLines={1} style={styles.date}>
          {sourceLabel ? `${requestedLabel} · ${sourceLabel}` : requestedLabel}
        </Text>
        {jobId ? <ReviewActions key={jobId} jobId={jobId} /> : null}
      </View>
    </>
  );
  const pressProps = {
    onPress,
    onLongPress: hasActions ? handleLongPress : undefined,
    delayLongPress: 300,
  };

  // Only the album's own row presses, so a near miss on a track's Approve or
  // Deny doesn't close it.
  if (item.children?.length) {
    return (
      <Card>
        <Pressable
          {...pressProps}
          accessibilityRole="button"
          accessibilityState={{ expanded: showTracks }}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          {content}
          <AppIcon
            name={showTracks ? "chevronUp" : "chevronDown"}
            size={18}
            color={colors.subtle}
          />
        </Pressable>
        {showTracks ? (
          <View style={[styles.tracks, { borderTopColor: colors.separator }]}>
            <ActivityAlbumTracks
              tracks={item.children}
              review={{ canPreview }}
            />
          </View>
        ) : null}
      </Card>
    );
  }

  return (
    <Card {...pressProps} disabled={!onPress && !hasActions} style={styles.row}>
      {content}
    </Card>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
  },
  tracks: {
    marginHorizontal: 10,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pressed: {
    opacity: 0.8,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...Fonts.semiBold,
  },
  statusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  date: {
    opacity: 0.7,
  },
});
