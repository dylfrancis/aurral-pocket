import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackIndexSlot } from "@/components/library/TrackIndexSlot";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { TrackTitle } from "@/components/ui/TrackTitle";
import { Text } from "@/components/ui/Text";
import { useColors } from "@/hooks/use-colors";
import { UNPLAYABLE_OPACITY } from "@/constants/theme";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useNoPreview } from "@/hooks/player/use-no-preview";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import {
  editorialPlayerId,
  type EditorialTrackItem,
} from "@/lib/discover/editorial-queue";

const COVER_SIZE = 44;

export type TrackDownloadState = "idle" | "sending" | "queued";

type Props = {
  item: EditorialTrackItem;
  position: number;
  /** The list's highest number, which sets how wide the number's slot is. */
  highestNumber: number;
  /** While Go to Album or Go to Artist looks the page up by name. */
  isLookingUpLink: boolean;
  onPress: (item: EditorialTrackItem) => void;
  onOpenActions: (item: EditorialTrackItem) => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (item: EditorialTrackItem, place: QueuePlace) => void;
  /** Omit when the listener can't ask for downloads. */
  onDownload?: (item: EditorialTrackItem) => void;
  downloadState?: TrackDownloadState;
};

/** A song the Library doesn't have plays its preview, with a ↓ to download it. */
export const BrowseTrackRow = React.memo(function BrowseTrackRow({
  item,
  position,
  highestNumber,
  isLookingUpLink,
  onPress,
  onOpenActions,
  onQueue,
  onDownload,
  downloadState = "idle",
}: Props) {
  const colors = useColors();
  const { track } = item;
  const owned = !!track.owned;
  const { isCurrent, isPlaying, isLoading } = useTrackPlayback(
    editorialPlayerId(item),
  );
  const { noPreview, orExplain } = useNoPreview(
    owned
      ? null
      : {
          artist: track.artistName,
          title: track.trackName,
          durationMs: track.durationMs,
        },
  );

  return (
    <SwipeToQueue
      rowKey={item.id}
      onQueue={
        onQueue && !noPreview ? (place) => onQueue(item, place) : undefined
      }
    >
      <View style={[styles.row, { borderBottomColor: colors.separator }]}>
        {/* The ↓ and ⋯ sit outside the pressable, so they can't also play. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${track.trackName}, ${track.artistName}${owned ? "" : ", preview"}`}
          onPress={() => orExplain(() => onPress(item))}
          onLongPress={() => onOpenActions(item)}
          style={({ pressed }) => [
            styles.content,
            noPreview ? { opacity: UNPLAYABLE_OPACITY } : null,
            pressed ? { opacity: 0.6 } : null,
          ]}
        >
          <TrackIndexSlot
            number={position}
            highestNumber={highestNumber}
            isCurrent={isCurrent}
            isPlaying={isPlaying}
            isLoading={!owned && isLoading}
          />
          <CoverArtImage
            type="album"
            mbid=""
            coverUrl={track.owned?.artworkUrl ?? track.artworkUrl}
            size={COVER_SIZE}
            borderRadius={4}
          />
          <View style={styles.body}>
            <TrackTitle title={track.trackName} isCurrent={isCurrent} />
            <View style={styles.captionLine}>
              {owned ? null : <PreviewTag />}
              <Text variant="caption" numberOfLines={1} style={styles.caption}>
                {track.artistName}
              </Text>
            </View>
          </View>
          {isLookingUpLink ? (
            <ActivityIndicator size="small" color={colors.subtle} />
          ) : null}
        </Pressable>
        {!owned && onDownload ? (
          <DownloadButton
            trackName={track.trackName}
            state={downloadState}
            onPress={() => onDownload(item)}
          />
        ) : null}
        <View style={styles.menu}>
          <TrackMenuButton
            trackName={track.trackName}
            onPress={() => onOpenActions(item)}
          />
        </View>
      </View>
    </SwipeToQueue>
  );
});

function DownloadButton({
  trackName,
  state,
  onPress,
}: {
  trackName: string;
  state: TrackDownloadState;
  onPress: () => void;
}) {
  const colors = useColors();
  if (state === "sending") {
    return (
      <View style={styles.download}>
        <ActivityIndicator size="small" color={colors.subtle} />
      </View>
    );
  }
  const queued = state === "queued";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        queued ? `${trackName} is downloading` : `Download ${trackName}`
      }
      accessibilityState={{ disabled: queued }}
      disabled={queued}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.download, { opacity: pressed ? 0.5 : 1 }]}
    >
      <AppIcon
        name={queued ? "time" : "download"}
        size={22}
        color={queued ? colors.subtle : colors.brand}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  content: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    gap: 8,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  captionLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  caption: {
    flexShrink: 1,
  },
  download: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  // The target is wider than its glyph, so it overlaps the row's padding to
  // keep the glyph near the edge, as the Library playlist rows do.
  menu: {
    width: 32,
    alignItems: "center",
    marginRight: -8,
  },
});
