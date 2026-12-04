import React from "react";
import { StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import * as Haptics from "expo-haptics";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { Text } from "@/components/ui/Text";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { ActivityStatusBadge } from "./ActivityStatusBadge";
import { ReviewActions } from "./ReviewActions";
import { ReviewPreviewThumb } from "./ReviewPreviewThumb";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import { formatDate } from "@/lib/date-time";
import {
  activitySourceLabel,
  activityUpgradeLabel,
} from "@/lib/activity-views";
import { Fonts } from "@/constants/theme";
import type { DownloadStatusEntry } from "@/lib/types/library";
import { activityArtistMbid, type ActivityItem } from "@/lib/types/activity";
import { useColors } from "@/hooks/use-colors";

const KIND_ICONS: Record<string, IconKey> = {
  artist_added: "artist",
  track_download: "song",
  album_requested: "album",
  album_download: "album",
  missing_track_search: "search",
};

function fallbackIcon(item: ActivityItem): IconKey {
  return KIND_ICONS[item.kind ?? ""] ?? "song";
}

function secondaryText(item: ActivityItem): string | null {
  // A blocked job's subtitle says little; the staged filename is what the user
  // needs in order to decide whether to approve it.
  if (item.status === "blocked" && item.sourceFilename) {
    return item.sourceFilename;
  }
  // An album download carries its first track's subtitle, so it gets its own.
  if (item.kind === "album_download") {
    const tracks = item.children?.length ?? 0;
    const progress =
      item.status === "completed" && tracks > 0
        ? `${tracks} ${tracks === 1 ? "track" : "tracks"}`
        : item.progressLabel;
    return [item.artistName, progress].filter(Boolean).join(" · ") || null;
  }
  return item.subtitle;
}

/** Blocked jobs are the only rows that carry an inline decision. */
function reviewJobId(item: ActivityItem): string | null {
  return item.status === "blocked" && item.jobId ? item.jobId : null;
}

type ActivityRowProps = {
  item: ActivityItem;
  downloadEntry?: DownloadStatusEntry;
  hasActions: boolean;
  onPress?: () => void;
  onLongPress: () => void;
};

export const ActivityRow = React.memo(function ActivityRow({
  item,
  downloadEntry,
  hasActions,
  onPress,
  onLongPress,
}: ActivityRowProps) {
  const colors = useColors();
  // This row is memoized, so subscribe here: a changed server format has to
  // repaint the date even when the item props stay the same.
  useDateTimeFormat();

  const artistMbid = activityArtistMbid(item);
  const requestedLabel = formatDate(new Date(item.requestedAt), {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const subtitle = secondaryText(item);
  const jobId = reviewJobId(item);
  const upgradeLabel = activityUpgradeLabel(item);
  const sourceLabel = activitySourceLabel(item);

  const handleLongPress = () => {
    if (!hasActions) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    onLongPress();
  };

  const artwork = artistMbid ? (
    <CoverArtImage type="artist" mbid={artistMbid} size={56} />
  ) : (
    <View
      style={[
        styles.thumbPlaceholder,
        { backgroundColor: colors.separator, borderRadius: 8 },
      ]}
    >
      <AppIcon name={fallbackIcon(item)} size={22} color={colors.subtle} />
    </View>
  );

  return (
    <Card
      onPress={onPress}
      onLongPress={hasActions ? handleLongPress : undefined}
      delayLongPress={300}
      disabled={!onPress && !hasActions}
      style={styles.row}
    >
      {jobId ? (
        <ReviewPreviewThumb
          preview={{
            jobId,
            filename: item.sourceFilename,
            title: item.trackName || item.sourceFilename || item.title,
            artist: item.artistName || "Unknown Artist",
            album: item.albumName ?? "",
          }}
          artistMbid={artistMbid}
        >
          {artwork}
        </ReviewPreviewThumb>
      ) : (
        <View style={styles.thumb}>{artwork}</View>
      )}

      <View style={styles.meta}>
        <Text
          variant="body"
          numberOfLines={1}
          style={[styles.title, { color: colors.text }]}
        >
          {item.title}
        </Text>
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
        {jobId ? <ReviewActions jobId={jobId} /> : null}
      </View>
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
  thumb: {
    width: 56,
    height: 56,
  },
  thumbPlaceholder: {
    width: 56,
    height: 56,
    justifyContent: "center",
    alignItems: "center",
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
