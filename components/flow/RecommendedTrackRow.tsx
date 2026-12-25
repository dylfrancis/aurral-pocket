import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { TrackTitle } from "@/components/ui/TrackTitle";
import { Chip } from "@/components/ui/Chip";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { Text } from "@/components/ui/Text";
import { IS_IOS } from "@/constants/platform";
import { UNPLAYABLE_OPACITY } from "@/constants/theme";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useNoPreview } from "@/hooks/player/use-no-preview";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import { useColors } from "@/hooks/use-colors";
import { editorialPlayerId } from "@/lib/discover/editorial-queue";
import type { RecommendationRow } from "@/lib/playlist-recommendations";

const COVER_SIZE = 44;

type Props = {
  row: RecommendationRow;
  playlistName: string;
  /** While Go to Album or Go to Artist looks the page up by name. */
  isLookingUpLink: boolean;
  onPress: (row: RecommendationRow) => void;
  onAdd: (row: RecommendationRow) => void;
  /** Opens the song's sheet from ⋯ and from a long press. */
  onOpenActions: (row: RecommendationRow) => void;
  onQueue: (row: RecommendationRow, place: QueuePlace) => void;
};

/**
 * A suggested song, laid out like the playlist's own rows but with no number,
 * since it isn't in the playlist yet. A song the Library doesn't have plays
 * its preview and says so.
 */
export const RecommendedTrackRow = React.memo(function RecommendedTrackRow({
  row,
  playlistName,
  isLookingUpLink,
  onPress,
  onAdd,
  onOpenActions,
  onQueue,
}: Props) {
  const colors = useColors();
  const { track } = row;
  const isPreview = !track.owned;
  const { isCurrent, isLoading } = useTrackPlayback(editorialPlayerId(row));
  const { noPreview, orExplain } = useNoPreview(
    isPreview
      ? {
          artist: track.artistName,
          title: track.trackName,
          durationMs: track.durationMs,
        }
      : null,
  );

  return (
    <SwipeToQueue
      rowKey={row.id}
      onQueue={noPreview ? undefined : (place) => onQueue(row, place)}
    >
      <View style={[styles.row, { borderBottomColor: colors.separator }]}>
        {/* Add and ⋯ sit outside the pressable, so they can't also play. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isPreview ? `${track.trackName}, preview` : track.trackName
          }
          onPress={() => orExplain(() => onPress(row))}
          onLongPress={() => onOpenActions(row)}
          style={({ pressed }) => [
            styles.content,
            noPreview ? { opacity: UNPLAYABLE_OPACITY } : null,
            pressed ? { opacity: 0.6 } : null,
          ]}
        >
          <CoverArtImage
            type="album"
            mbid=""
            coverUrl={track.owned?.artworkUrl ?? track.artworkUrl}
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
          {(isPreview && isLoading) || isLookingUpLink ? (
            <ActivityIndicator size="small" color={colors.subtle} />
          ) : null}
        </Pressable>
        <Chip
          label="Add"
          variant="neutral"
          size="md"
          onPress={() => onAdd(row)}
          accessibilityLabel={`Add ${track.trackName} to ${playlistName}`}
        />
        <View style={styles.menu}>
          <TrackMenuButton
            trackName={track.trackName}
            onPress={() => onOpenActions(row)}
          />
        </View>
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
  // As the playlist's rows have it: wider than its glyph, overlapping the
  // row's padding to keep the glyph near the edge.
  menu: {
    width: IS_IOS ? 44 : 48,
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
});
