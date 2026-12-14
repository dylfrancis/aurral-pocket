import React, { useMemo } from "react";
import {
  AddToLibraryButton,
  type LibraryRequest,
} from "@/components/library/AddToLibraryButton";
import { AlbumTrackRow } from "@/components/library/AlbumTrackRow";
import { SongMarks, useSongMarks } from "@/components/library/SongMarks";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackIndexSlot } from "@/components/library/TrackIndexSlot";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import type { Track } from "@/lib/types/library";
import { useColors } from "@/hooks/use-colors";

type TrackRowProps = {
  track: Track;
  /** The list's highest track number, which sets how wide the number's slot is. */
  highestNumber: number;
  /**
   * Shown in place of the track's own title and number, such as a plugin's
   * album groups give. The player keeps the track's own.
   */
  display?: { title?: string; number?: string; numberWidth?: number };
  /** Under the title. */
  artist?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Opens the track's action sheet. Omitted, the row shows no menu button. */
  onMenuPress?: () => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (place: QueuePlace) => void;
  /** Can't play right now: offline, and not saved on the phone. */
  unavailable?: boolean;
  /** Shows ↓ before the artist once the track is on the phone. */
  markSaved?: boolean;
  popular?: boolean;
  /** Offered for a track with no file, which the button asks Aurral for. */
  libraryRequest?: LibraryRequest;
};

export const TrackRow = React.memo(function TrackRow({
  track,
  highestNumber,
  display,
  artist,
  onPress,
  onLongPress,
  onMenuPress,
  onQueue,
  unavailable = false,
  markSaved = false,
  popular = false,
  libraryRequest,
}: TrackRowProps) {
  const colors = useColors();
  const trackId = String(track.id);
  const { isCurrent, isPlaying } = useTrackPlayback(trackId);
  const song = useMemo(
    () => ({
      favorite: track.identityKey
        ? { kind: "song" as const, key: track.identityKey }
        : null,
      libraryTrackId: trackId,
      favoriteInList: track.userFavorite,
    }),
    [track.identityKey, trackId, track.userFavorite],
  );
  const marks = useSongMarks(song, markSaved ? trackId : null);
  const hasMarks = marks.favorite || marks.saved;

  return (
    <SwipeToQueue
      rowKey={trackId}
      // A track with no file has nothing to queue.
      onQueue={track.streamPath ? onQueue : null}
    >
      <AlbumTrackRow
        leading={
          <TrackIndexSlot
            number={display?.number ?? track.trackNumber}
            highestNumber={highestNumber}
            numberWidth={display?.numberWidth}
            isCurrent={isCurrent}
            isPlaying={isPlaying}
          />
        }
        title={display?.title ?? track.trackName}
        // Owned is the usual case, so only a missing file is marked.
        titleStyle={track.hasFile ? undefined : { color: colors.subtle }}
        subtitle={artist}
        subtitleLeading={hasMarks ? <SongMarks {...marks} /> : undefined}
        popular={popular}
        active={isCurrent}
        trailing={
          libraryRequest && !track.hasFile ? (
            <AddToLibraryButton song={libraryRequest} title={track.trackName} />
          ) : null
        }
        onMenuPress={onMenuPress}
        onPress={onPress}
        onLongPress={onLongPress}
        // Faded, not disabled: every tap reaches the screen, which explains why
        // the track can't play. Swallowing it here would make an unplayable
        // track look like a broken player.
        dimmed={unavailable}
      />
    </SwipeToQueue>
  );
});
