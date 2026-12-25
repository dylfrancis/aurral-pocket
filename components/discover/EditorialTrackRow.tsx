import React, { useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AddToLibraryButton } from "@/components/library/AddToLibraryButton";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { TrackTitle } from "@/components/ui/TrackTitle";
import { Text } from "@/components/ui/Text";
import { IS_IOS } from "@/constants/platform";
import { UNPLAYABLE_OPACITY } from "@/constants/theme";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useNoPreview } from "@/hooks/player/use-no-preview";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import {
  editorialPlayerId,
  type EditorialTrackItem,
} from "@/lib/discover/editorial-queue";
import { editorialTrackRequest } from "@/lib/library-downloads";
import type { TrendingMovement } from "@/lib/types/search";
import { ChartRank } from "./ChartRank";
import { useColors } from "@/hooks/use-colors";

const COVER_SIZE = 44;

type Props = {
  item: EditorialTrackItem;
  /** While Go to Album or Go to Artist looks the page up by name. */
  isLookingUpLink: boolean;
  onPress: (item: EditorialTrackItem) => void;
  rank?: number;
  movement?: TrendingMovement;
  /** Opens the song's sheet from ⋯ and from a long press. */
  onOpenActions?: (item: EditorialTrackItem) => void;
  /** Offers Add to Library on a song the Library doesn't have. */
  offerLibraryAdd?: boolean;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (item: EditorialTrackItem, place: QueuePlace) => void;
};

/** A chart song. A tap plays the Library's song, or else its preview. */
export const EditorialTrackRow = React.memo(function EditorialTrackRow({
  item,
  isLookingUpLink,
  onPress,
  rank,
  movement,
  onOpenActions,
  offerLibraryAdd = false,
  onQueue,
}: Props) {
  const colors = useColors();
  const { track } = item;
  const isPreview = !track.owned;
  const { isCurrent, isPlaying, isLoading } = useTrackPlayback(
    editorialPlayerId(item),
  );
  const { noPreview, orExplain } = useNoPreview(
    isPreview
      ? {
          artist: track.artistName,
          title: track.trackName,
          durationMs: track.durationMs,
        }
      : null,
  );
  const libraryRequest = useMemo(
    () =>
      offerLibraryAdd && !track.owned
        ? { request: editorialTrackRequest(track) }
        : null,
    [offerLibraryAdd, track],
  );

  return (
    <SwipeToQueue
      rowKey={item.id}
      onQueue={
        onQueue && !noPreview ? (place) => onQueue(item, place) : undefined
      }
    >
      <View style={[styles.row, { borderBottomColor: colors.separator }]}>
        {/* Add and ⋯ sit outside the pressable, so they can't also play. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${track.trackName}, ${track.artistName}${isPreview ? ", preview" : ""}`}
          accessibilityValue={isPlaying ? { text: "Playing" } : undefined}
          onPress={() => orExplain(() => onPress(item))}
          onLongPress={onOpenActions ? () => onOpenActions(item) : undefined}
          style={({ pressed }) => [
            styles.content,
            noPreview ? { opacity: UNPLAYABLE_OPACITY } : null,
            pressed ? { opacity: 0.6 } : null,
          ]}
        >
          {rank !== undefined ? (
            <ChartRank position={rank} movement={movement} />
          ) : null}
          <CoverArtImage
            type="album"
            mbid=""
            coverUrl={track.artworkUrl}
            size={COVER_SIZE}
            borderRadius={6}
          />
          <View style={styles.body}>
            <TrackTitle title={track.trackName} isCurrent={isCurrent} />
            <View style={styles.captionLine}>
              {isPreview ? <PreviewTag /> : null}
              <Text variant="caption" numberOfLines={1} style={styles.caption}>
                {track.artistName}
              </Text>
            </View>
          </View>
          {isLoading || isLookingUpLink ? (
            <ActivityIndicator size="small" color={colors.subtle} />
          ) : null}
        </Pressable>
        {libraryRequest ? (
          <AddToLibraryButton song={libraryRequest} title={track.trackName} />
        ) : null}
        {onOpenActions ? (
          <View style={styles.menu}>
            <TrackMenuButton
              trackName={track.trackName}
              onPress={() => onOpenActions(item)}
            />
          </View>
        ) : null}
      </View>
    </SwipeToQueue>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  content: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    gap: 10,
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
  // As a playlist's rows have it: wider than its glyph, overlapping the
  // row's padding to keep the glyph near the edge.
  menu: {
    width: IS_IOS ? 44 : 48,
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
});
