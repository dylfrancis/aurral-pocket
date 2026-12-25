import React from "react";
import {
  AddToLibraryButton,
  type LibraryRequest,
} from "@/components/library/AddToLibraryButton";
import { AlbumTrackRow } from "@/components/library/AlbumTrackRow";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackIndexSlot } from "@/components/library/TrackIndexSlot";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { Text } from "@/components/ui/Text";
import type { EditionTrack } from "@/hooks/library/use-edition-tracks";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useNoPreview } from "@/hooks/player/use-no-preview";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import { useColors } from "@/hooks/use-colors";
import { editionPreviewId, editionTrackArtist } from "@/lib/editions";

/**
 * A track an album lists that the Library has no file for. A tap plays its
 * preview, and its button adds the song.
 */
export const PreviewTrackRow = React.memo(function PreviewTrackRow({
  track,
  highestNumber,
  numberWidth,
  albumArtist,
  libraryRequest,
  owned = false,
  showDuration = false,
  unavailable = false,
  onPress,
  onOpenActions,
  onQueue,
}: {
  track: EditionTrack;
  /** The list's highest number, which sets how wide the number's slot is. */
  highestNumber: number;
  /** The slot's measured width, when not all the list's numbers are digits. */
  numberWidth?: number;
  albumArtist: string;
  /** Null for a song that can't be added, such as one the Library has. */
  libraryRequest: LibraryRequest | null;
  /** The Library has the song on another album, so it plays that file. */
  owned?: boolean;
  showDuration?: boolean;
  /** Can't play right now, with no connection. */
  unavailable?: boolean;
  onPress: (track: EditionTrack) => void;
  /** Omitted, the row shows no ⋯. */
  onOpenActions?: (track: EditionTrack, song: LibraryRequest | null) => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (track: EditionTrack, place: QueuePlace) => void;
}) {
  const colors = useColors();
  const playerId = editionPreviewId(track);
  const { isCurrent, isPlaying, isLoading } = useTrackPlayback(playerId);
  const { noPreview, orExplain } = useNoPreview({
    artist: editionTrackArtist(track, albumArtist),
    title: track.title,
    durationMs: track.length,
  });
  const openActions = onOpenActions
    ? () => onOpenActions(track, libraryRequest)
    : undefined;

  return (
    <SwipeToQueue
      rowKey={playerId}
      onQueue={
        onQueue && !noPreview ? (place) => onQueue(track, place) : undefined
      }
    >
      <AlbumTrackRow
        leading={
          <TrackIndexSlot
            number={track.trackNumber}
            highestNumber={highestNumber}
            numberWidth={numberWidth}
            isCurrent={isCurrent}
            isPlaying={isPlaying}
            isLoading={isLoading}
          />
        }
        title={track.title}
        titleAccessory={owned ? undefined : <PreviewTag />}
        popular={track.popular}
        active={isCurrent}
        trailing={
          <>
            {libraryRequest ? (
              <AddToLibraryButton song={libraryRequest} title={track.title} />
            ) : null}
            {showDuration && track.length ? (
              <Text variant="caption" style={{ color: colors.subtle }}>
                {formatDuration(track.length)}
              </Text>
            ) : null}
          </>
        }
        onMenuPress={openActions}
        onLongPress={openActions}
        onPress={() => orExplain(() => onPress(track))}
        dimmed={noPreview || unavailable}
        accessibilityRole="button"
        accessibilityLabel={owned ? track.title : `${track.title}, preview`}
      />
    </SwipeToQueue>
  );
});

function formatDuration(ms: number): string {
  const totalSeconds = Math.round(ms / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${Math.floor(totalSeconds / 60)}:${seconds}`;
}
