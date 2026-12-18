import React, { useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { AddToLibraryButton } from "@/components/library/AddToLibraryButton";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { Text } from "@/components/ui/Text";
import { useCanAddSongs } from "@/hooks/library/use-add-track-to-library";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { editorialTrackRequest } from "@/lib/library-downloads";
import type { EditorialTrack, TrendingMovement } from "@/lib/types/search";
import { ChartRank } from "./ChartRank";
import { useColors } from "@/hooks/use-colors";

const COVER_SIZE = 44;
const PLAY_BUTTON_SIZE = 32;

export type EditorialTrackItem<Track extends EditorialTrack = EditorialTrack> =
  { id: string; track: Track };

type Props = {
  item: EditorialTrackItem;
  isPlaying: boolean;
  isLoading: boolean;
  progress: number;
  isLookingUpLink: boolean;
  onTogglePreview: (item: EditorialTrackItem) => void;
  onOpenArtist: (item: EditorialTrackItem) => void;
  onOpenAlbum: (item: EditorialTrackItem) => void;
  rank?: number;
  movement?: TrendingMovement;
  /** Opens the song's actions. Omitted, the row shows no ⋯. */
  onOpenActions?: (item: EditorialTrackItem) => void;
  /** Offers Add to Library on a song the Library doesn't have. */
  offerLibraryAdd?: boolean;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (item: EditorialTrackItem, place: QueuePlace) => void;
};

/** A plain View, so a screen reader can reach each of the row's actions. */
export const EditorialTrackRow = React.memo(function EditorialTrackRow({
  item,
  isPlaying,
  isLoading,
  progress,
  isLookingUpLink,
  onTogglePreview,
  onOpenArtist,
  onOpenAlbum,
  rank,
  movement,
  onOpenActions,
  offerLibraryAdd = false,
  onQueue,
}: Props) {
  const colors = useColors();
  const { track } = item;
  // The id the player holds the song under, as `rowPlayerId` maps chart rows.
  const { isCurrent } = useTrackPlayback(track.owned?.id ?? item.id);
  const libraryRequest = useMemo(
    () =>
      offerLibraryAdd && !track.owned
        ? { request: editorialTrackRequest(track) }
        : null,
    [offerLibraryAdd, track],
  );
  // A song with no clip has only Add to Library to offer.
  const canAddSongs = useCanAddSongs();
  const hasActions =
    !!track.preview_url || !!track.owned || (!!libraryRequest && canAddSongs);

  return (
    <SwipeToQueue
      rowKey={item.id}
      onQueue={
        onQueue && (track.preview_url || track.owned)
          ? (place) => onQueue(item, place)
          : undefined
      }
    >
      <View style={[styles.row, { borderBottomColor: colors.separator }]}>
        {rank !== undefined ? (
          <ChartRank position={rank} movement={movement} />
        ) : null}
        <View style={styles.playSlot}>
          {track.preview_url || track.owned ? (
            <Pressable
              onPress={() => onTogglePreview(item)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`${isPlaying ? "Pause" : track.owned ? "Play" : "Preview"} ${track.trackName}`}
              style={({ pressed }) => [
                styles.playButton,
                {
                  backgroundColor: isPlaying ? colors.brand : colors.separator,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <AppIcon
                  name={isPlaying ? "pause" : "play"}
                  size={14}
                  color={isPlaying ? colors.buttonPrimaryText : colors.text}
                  style={isPlaying ? undefined : styles.playIcon}
                />
              )}
            </Pressable>
          ) : null}
        </View>
        <CoverArtImage
          type="album"
          mbid=""
          coverUrl={track.artworkUrl}
          size={COVER_SIZE}
          borderRadius={6}
        />
        <View style={styles.body}>
          <Text
            variant="body"
            numberOfLines={1}
            style={isCurrent ? { color: colors.brandStrong } : undefined}
          >
            {track.trackName}
          </Text>
          <View style={styles.links}>
            <TrackLink
              label={track.artistName}
              accessibilityLabel={`Open artist ${track.artistName}`}
              onPress={() => onOpenArtist(item)}
            />
            {track.albumName ? (
              <>
                <Text variant="caption"> · </Text>
                <TrackLink
                  label={track.albumName}
                  accessibilityLabel={`Open album ${track.albumName}`}
                  onPress={() => onOpenAlbum(item)}
                />
              </>
            ) : null}
          </View>
          {isPlaying ? (
            <View
              style={[
                styles.progressBar,
                { backgroundColor: colors.separator },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${progress * 100}%`,
                    backgroundColor: colors.brand,
                  },
                ]}
              />
            </View>
          ) : null}
        </View>
        {isLookingUpLink ? (
          <ActivityIndicator size="small" color={colors.subtle} />
        ) : null}
        {libraryRequest ? (
          <AddToLibraryButton song={libraryRequest} title={track.trackName} />
        ) : null}
        {onOpenActions && hasActions ? (
          <TrackMenuButton
            trackName={track.trackName}
            onPress={() => onOpenActions(item)}
          />
        ) : null}
      </View>
    </SwipeToQueue>
  );
});

function TrackLink({
  label,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8 }}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.5 : 1 }]}
    >
      <Text variant="caption" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  playSlot: {
    width: PLAY_BUTTON_SIZE,
    height: PLAY_BUTTON_SIZE,
  },
  playButton: {
    width: PLAY_BUTTON_SIZE,
    height: PLAY_BUTTON_SIZE,
    borderRadius: PLAY_BUTTON_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  playIcon: {
    marginLeft: 2,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  links: {
    flexDirection: "row",
    alignItems: "center",
  },
  link: {
    flexShrink: 1,
  },
  progressBar: {
    height: 2,
    borderRadius: 1,
    marginTop: 4,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 1,
  },
});
